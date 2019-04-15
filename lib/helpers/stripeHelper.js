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

    saveItem(newItem){
        return new Promise(async (resolve, reject) => {
            //Laughlete Products that contain multiple colors are saved as seperate products in Stripe

            try{
                const stripeProductsAndSKUs = await this.laughleteToStripeProductGenerator(newItem);

                let requests = stripeProductsAndSKUs.reduce((promiseChain, productAndSku) => {
                    return promiseChain.then(() => new Promise(async (resolve, reject) => {
                        try{
                            await this.saveProductToStripe(productAndSku.product);
                            await this.saveSKUToStripe(productAndSku.sku);
                            return resolve();
                        }catch(error){  
                            debug(error);
                            return reject(error);
                        }
                        
                    }));
                }, Promise.resolve());

                await requests;

            }catch(error){
                return reject(error);
            }
             

        })
        
    }

    updateItem(item){
        return new Promise(async (resolve, reject) => {
            if(!item.id) return reject(new boom('item is missing id'));
            try{
                const oldItem = await this.stripe.products.retrieve(item.id);
                
            }catch(error){
                if(error.statusCode === 404){//item doesn't exist, save as new
                    try{
                        await this.saveItem(item);
                    }catch(error2){
                        if(error2){
                            return reject(error2);
                        }
                    }
                }
                return resolve(new boom(error));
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
}

module.exports = StripeHelper;