const boom = require('boom');
const debug = require('debug')('mongoStripeHelper:stripeHelper');
const config = require('config');
const _ = require('lodash');

class StripeHelper {

    constructor(params){
        this.stripeToken = params.stripeToken;
        this.stripeSecret = params.stripeSecret;
        this.inventoryImageBucketURL = params.inventoryImageBucketURL;

        this.stripe = require('stripe')(this.stripeSecret);
    }

    saveItemAndSKUs(newItem){
        return new Promise(async (resolve, reject) => {
            //Laughlete Products that contain multiple colors are saved as seperate products in Stripe

            try{
                /**Returns an array of Objects container a Stripe Product and Stripe SKU */
                const stripeProductsAndSKUs = await this.laughleteToStripeProductGenerator(newItem);

                let requests = stripeProductsAndSKUs.reduce((promiseChain, productAndSku) => {
                    return promiseChain.then(() => new Promise(async (resolve, reject) => {
                        try{
                            purgeStripe(stripeProductsAndSKUs);
                            const savedProduct = await this.saveOrUpdateStripeProduct(productAndSku.product);


                            const savedSKU = await this.saveOrUpdateStripeSKU(productAndSku.sku);
                            return resolve({product: savedProduct, SKU: savedSKU});
                        }catch(error){
                            debug(error);
                            return reject(error);
                        }
                        
                    }));
                }, Promise.resolve());

                await requests;

                return resolve(stripeProductsAndSKUs);

            }catch(error){
                return reject(error);
            }
        })
    }

    saveOrUpdateStripeProduct(product){
        return new Promise(async (resolve, reject) => {
            let savedProduct;
            try{
                //If item does not exist, error is thrown and handled in catch statement
                const oldItem = await this.stripe.products.retrieve(product.id);
                debug('old product exists', oldItem);
                savedProduct = await this.updateProductToStripe(product);
                return resolve(savedProduct);
            }catch(error){
                debug(error);
                if(error.statusCode === 404){//item doesn't exist, save as new
                    try{
                        savedProduct = await this.saveProductToStripe(product);
                        return resolve(savedProduct);
                    }catch(error2){
                        debug('Failed saving new product to Stripe', error2);
                        return reject(error);
                    }
                }else{
                    debug('Failed updating Stripe product', product, error);
                    return reject(error);
                }
            }
        })
    }

    saveOrUpdateStripeSKU(sku){
        return new Promise(async (resolve, reject) => {
            let savedSKU;
            try{
                //If item does not exist, error is thrown and handled in catch statement
                const oldItem = await this.stripe.skus.retrieve(sku.id);
                debug('old product exists', oldItem);
                savedSKU = await this.updateSKUToStripe(sku);
                return resolve(savedSKU);
            }catch(error){
                debug(error);
                if(error.statusCode === 404){//item doesn't exist, save as new
                    try{
                        savedSKU = await this.saveSKUToStripe(sku);
                        return resolve(savedSKU);
                    }catch(error2){
                        debug('Failed saving new sku to Stripe', error2);
                        return reject(error);
                    }
                }else{
                    debug('Failed updating Stripe product', sku, error);
                    return reject(error);
                }
            }
        });
    }

    //Create Stripe object from Laughlete objects as per https://stripe.com/docs/api/products/create
    laughleteToStripeProductGenerator(laughleteItem){
        return new Promise(async (resolve, reject) => {
            if(!laughleteItem.colors) return reject(new boom('Item can\'t be saved to Stripe: missing colors'));

            let stripeObjects = [];
            debug(laughleteItem);
            const itemCategories = (laughleteItem.categories) ? laughleteItem.categories.join('|') : '';

            let requests = laughleteItem.colors.reduce((promiseChain, color) => {
                return promiseChain.then(() => new Promise(async (resolve) => {
                    const STRIPE_IMAGE_LIMIT = 8;
                    let imageURLs = [];//store item's specific color's images here
                    for(let i = 0; i < color.croppedImages.length && i < STRIPE_IMAGE_LIMIT; i++){
                        const imageID = color.croppedImages[i].id;
                        imageURLs.push(`${this.inventoryImageBucketURL}${laughleteItem.id}-${imageID}.jpg`)
                    }
                    const attributes = {
                        cut: laughleteItem.cut,
                        categories: itemCategories,
                        descriptionLong: laughleteItem.descriptionLong,
                        parentProductID: laughleteItem.id,
                        color: color.color.text
                    };
                    const newItemSuffix = color.color.text.replace(/\s/g, "_");
                    const newItemID = `${laughleteItem.id}-${newItemSuffix}`
                    const newStripeProduct = {
                        id: newItemID,
                        name: `${laughleteItem.name}-${newItemSuffix}`,
                        type: 'good',
                        active: laughleteItem.active,
                        caption: laughleteItem.descriptionShort,
                        attributes: ['cut', 'categories', 'descriptionLong', 'parentProductID', 'color'],
                        shippable: true,
                        metadata: attributes,
                        images: imageURLs,
                        url: `${config.get('laughlete.itemURLPrefix')}${laughleteItem.id}`
                    }
                    
                    try{
                        const items = await this.createProductsBySize(newStripeProduct, laughleteItem.price, color.sizeAmounts, attributes);
                        stripeObjects.push(...items);
                        return resolve();
                    }catch(error){
                        debug(error);
                        return reject(error);
                    }
                    return
                }));
            }, Promise.resolve());

            await requests;

            
            return resolve(stripeObjects);
        });
    }

    
    createProductsBySize(parentProduct, price, sizeAmounts, attributes){
        return new Promise(async (resolve, reject) => {
            let newItems = [];
            for(let size in sizeAmounts){
                let deep = _.cloneDeep(parentProduct);
                deep.metadata.size = size;
                deep.id = `${deep.id}-${size}`;

                try{
                    const sku = this.createSKUForProduct(deep, price, sizeAmounts[size], attributes);
                    newItems.push({product: deep, sku: sku});
                }catch(error){
                    debug(error);
                    return reject(error);
                }
            }
            return resolve(newItems);
        });
    }

    createSKUForProduct(product, price, quantity, attributes){
        const sku = {
            id: `sku_${product.id}`,
            currency: 'USD',
            inventory: {
                type: 'finite',
                quantity: quantity,
            },
            price: price,
            product: product.id,
            active: product.active,
            attributes: attributes
        };
        return sku;
    }

    saveProductToStripe(product){
        return new Promise(async (resolve, reject) => {
            try{
                const newObject = await this.stripe.products.create(product);
                return resolve(newObject);
            }catch(error){
                debug('Error saving new product', error);
                return resolve();
            }
        });
    }

    updateProductToStripe(product){
        return new Promise(async (resolve, reject) => {
            try{
                const id = product.id;
                delete product.id;
                delete product.type;

                const newObject = await this.stripe.products.update(id, product);
                return resolve(newObject);
            }catch(error){
                debug('Error saving new product', error);
                return resolve();
            }
        });
    }

    saveSKUToStripe(sku){
        return new Promise(async (resolve, reject) => {
            try{
                const newSKU = await this.stripe.skus.create(sku);
                return resolve(newSKU);
            }catch(error){
                debug('Error saving new sku', error);
                return resolve();
            }
            
        });
    }

    updateSKUToStripe(sku){
        return new Promise(async (resolve, reject) => {
            try{
                const id = sku.id;
                delete sku.id;
                delete sku.name;
                delete sku.caption;

                const newSKU = await this.stripe.skus.update(id, sku);
                return resolve(newSKU);
            }catch(error){
                //If someone Tries to alter the attributes this will fail
                debug('Error saving new sku', error);
                return resolve();
            }
            
        });
    }
}

module.exports = StripeHelper;