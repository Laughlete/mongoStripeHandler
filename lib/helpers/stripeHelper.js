'use strict'

const boom = require('boom');
const debug = require('debug')('mongoStripeHelper:stripeHelper');
const config = require('config');
const _ = require('lodash');


/**Private Functions */
const _purgeStripe = Symbol('purgeStripe');
const _deleteOrDeactiveteStripeProduct = Symbol('deleteOrDeactiveteStripeProduct');
const _getProductsSKUs = Symbol('getProductsSKUs');
const _deleteOrDeactivateSKU = Symbol('deleteOrDeactivateSKU');
const _saveOrUpdateStripeProduct = Symbol('saveOrUpdateStripeProduct');
const _saveOrUpdateStripeSKU = Symbol('saveOrUpdateStripeSKU');
const _laughleteToStripeSKUGenerator = Symbol('laughleteToStripeProductGenerator');
const _createSKUsBySize = Symbol('createProductsBySize');
const _createSKU = Symbol('createSKUForProduct');
const _saveProductToStripe = Symbol('saveProductToStripe');
const _updateProductToStripe = Symbol('updateProductToStripe');
const _saveSKUToStripe = Symbol('saveSKUToStripe');
const _updateSKUToStripe = Symbol('updateSKUToStripe');
const _stripifyProduct = Symbol('stripifyProduct');
//************************** */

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
                /**Returns an array of Stripe SKUs*/
                const newSKUs = await this[_laughleteToStripeSKUGenerator](newItem);

                const stripifiedProduct = await this[_stripifyProduct](newItem);


                const savedProduct = await this[_saveOrUpdateStripeProduct](stripifiedProduct);
                let savedSKUS = []

                await this[_purgeStripe](stripifiedProduct, newSKUs);
                let requests = newSKUs.reduce((promiseChain, sku) => {
                    return promiseChain.then(() => new Promise(async (resolve, reject) => {
                        try{
                            const savedSKU = await this[_saveOrUpdateStripeSKU](sku);
                            savedSKUS.push(savedSKU);
                            return resolve(savedSKU);
                        }catch(error){
                            debug('Error saving/updating product/sku', error);
                            return reject(error);
                        }
                        
                    }));
                }, Promise.resolve());

                await requests;

                return resolve({product: savedProduct, skus: savedSKUS});

            }catch(error){
                return reject(error);
            }
        })
    }

    [_stripifyProduct](laughleteItem){
        return new Promise(async (resolve, reject) => {
            if(!laughleteItem.colors) return reject(new boom('Product can\'t be Stripified: missing colors'));

            debug('Laughlete item', laughleteItem);
            const itemCategories = (laughleteItem.categories) ? laughleteItem.categories.join('|') : '';

            const imageURLs = laughleteItem.colors.map((color) => {
                if(color.croppedImages){
                    if(color.croppedImages.length){
                        const imageID = color.croppedImages[0].id;
                        return `${this.inventoryImageBucketURL}${laughleteItem.id}-${imageID}.jpg`;
                    }
                }
            })
            const newStripeProduct = {
                id: laughleteItem.id,
                name: laughleteItem.name,
                type: 'good',
                active: laughleteItem.active,
                caption: laughleteItem.descriptionShort,
                attributes: ['color', 'cut', 'size', 'categories', 'descriptionLong'],
                shippable: true,
                metadata: {
                    categories: itemCategories,
                    descriptionShort: laughleteItem.descriptionShort,
                    descriptionLong: laughleteItem.descriptionLong
                },
                images: imageURLs,
                url: `${config.get('laughlete.itemURLPrefix')}${laughleteItem.id}`
            }

            
            return resolve(newStripeProduct);
        });
    }

    /**
     * Public
     */
    fetchAllProducts(){
        return new Promise(async (resolve, reject) => {

            try{
                let starting_after = null;
                let listOfProducts = new Array();
                do{
                    let pageOfProducts;
                    if(starting_after){
                        pageOfProducts = await this.stripe.products.list({starting_after: starting_after, limit: 100});
                    }else{
                        pageOfProducts = await this.stripe.products.list({limit: 100});
                    }

                    if(pageOfProducts.has_more){
                        starting_after = pageOfProducts.data[pageOfProducts.data.length - 1].id;
                    }else{
                        starting_after = null;
                    }
                    listOfProducts.push(...pageOfProducts.data);
                }while(starting_after !== null);

                return resolve(listOfProducts);
            }catch(error){
                debug('Error fetching', error);
                return reject(error);
            }
        });
    }

    [_purgeStripe](stripifiedProduct, skusBeingSaved){
        return new Promise(async (resolve, reject) => {
            try{
                const productSKUs = await this[_getProductsSKUs](stripifiedProduct);
                const newSKUIDs = skusBeingSaved.map(sku => sku.id);
                const deactivatedSKUs = productSKUs.filter((oldSKU) => {
                    return newSKUIDs.indexOf(oldSKU.id) < 0;
                })
                let requests = deactivatedSKUs.reduce((promiseChain, sku) => {
                    return promiseChain.then(() => new Promise(async (resolve, reject) => {
                        try{
                            //Attempt to delete product's sku, if failed, try deactivating it, if that fails, it's used by another product
                            await this[_deleteOrDeactivateSKU](sku);
                            return resolve();
                        }catch(error2){
                            debug('Error deleting/deactivating product\'s sku', error2);
                            return reject(error2);
                        }
                        
                    }));
                }, Promise.resolve());

                await requests;
                return resolve();
            }catch(error){
                debug('Error deleting or deactivating SKU', error);
                return reject(error);
            }
        });
    }

    [_deleteOrDeactiveteStripeProduct](product){
        return new Promise(async (resolve, reject) =>{
            try{
                await this.stripe.products.del(product.id);
                return resolve();
            }catch(error){
                debug('Could not delete product', error);
                //TODO if can't delete because SKU has been used deactivate here
                return reject(error);
            }
        });
    }

    [_getProductsSKUs](product){
        return new Promise(async (resolve, reject) => {
            try{
                const allSKUsForProduct = await this.stripe.skus.list({product: product.id, limit: 100});
                return resolve(allSKUsForProduct.data);
            }catch(error){
                debug('Error fetching product\'s SKUs', error);
                return reject(error);
            }
        });
    }

    [_deleteOrDeactivateSKU](sku){
        return new Promise(async (resolve, reject) => {
            try{
                await this.stripe.skus.del(sku.id);
                return resolve();
            }catch(error){
                debug('Error deleting sku', error);
                return reject(error);
                //TODO test this once a sku has been used, rather than delete it deactivate it

            }
        })
    }

    [_saveOrUpdateStripeProduct](product){
        return new Promise(async (resolve, reject) => {
            let savedProduct;
            try{
                //If item does not exist, error is thrown and handled in catch statement
                const oldItem = await this.stripe.products.retrieve(product.id);
                debug('old product exists', oldItem);
                savedProduct = await this[_updateProductToStripe](product);
                return resolve(savedProduct);
            }catch(error){
                debug('Did not fetch old product, check if exists', error);
                if(error.statusCode === 404){//item doesn't exist, save as new
                    try{
                        savedProduct = await this[_saveProductToStripe](product);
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

    [_saveOrUpdateStripeSKU](sku){
        return new Promise(async (resolve, reject) => {
            let savedSKU;
            try{
                //If item does not exist, error is thrown and handled in catch statement
                const oldItem = await this.stripe.skus.retrieve(sku.id);
                debug('old sku exists', oldItem);
                savedSKU = await this[_updateSKUToStripe](sku);
                return resolve(savedSKU);
            }catch(error){
                debug('Old sku might not exist, must check', error);
                if(error.statusCode === 404){//item doesn't exist, save as new
                    try{
                        savedSKU = await this[_saveSKUToStripe](sku);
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

    //Create Stripe object and SKUs from Laughlete objects as per https://stripe.com/docs/api/products/create
    [_laughleteToStripeSKUGenerator](laughleteItem){
        return new Promise(async (resolve, reject) => {
            if(!laughleteItem.colors) return reject(new boom('Item can\'t be saved to Stripe: missing colors'));

            let newSKUs = [];
            debug('Laughlete item', laughleteItem);
            const itemCategories = (laughleteItem.categories) ? laughleteItem.categories.join('|') : '';

            //Process each color seperately
            let imageURLs = [];//store item's specific color's images here, Stripe will only save <= 8
            let requests = laughleteItem.colors.reduce((promiseChain, color) => {
                return promiseChain.then(() => new Promise(async (resolve) => {
                    //Push current color's first image into array 
                    if(color.croppedImages){
                        if(color.croppedImages.length){
                            const imageID = color.croppedImages[0].id;
                            imageURLs.push(`${this.inventoryImageBucketURL}${laughleteItem.id}-${imageID}.jpg`);
                        }
                    }
                    
                    const attributes = {
                        cut: laughleteItem.cut,
                        categories: itemCategories,
                        descriptionLong: laughleteItem.descriptionLong,
                        color: color.color.text
                    };
                    const newItemSuffix = color.color.text.replace(/\s/g, "_");//replace spaces with `_`
                    const newItemID = `${laughleteItem.id}-${newItemSuffix}`
                    
                    
                    try{
                        const skusForCurSize = await this[_createSKUsBySize](newItemID, laughleteItem.active, laughleteItem.price, color.sizeAmounts, attributes, laughleteItem.id);
                        newSKUs.push(...skusForCurSize);
                        return resolve();
                    }catch(error){
                        debug('Error creating products for different sizes', error);
                        return reject(error);
                    }
                    return
                }));
            }, Promise.resolve());

            await requests;

            
            return resolve(newSKUs);
        });
    }

    /**
     * Creates multiple products and SKUs for each size of a single Laughlete Product's color
     * @param {*} parentProduct Product that of one color sizes
     * @param {*} price 
     * @param {*} sizeAmounts 
     * @param {*} attributes 
     */
    [_createSKUsBySize](idSize, active, price, sizeAmounts, attributes, productID){
        return new Promise(async (resolve, reject) => {
            let newSKUs = [];
            for(let size in sizeAmounts){
                const skuID = `${idSize}-${size}`;
                attributes.size = size;

                try{
                    const sku = this[_createSKU](skuID, active, price, sizeAmounts[size], attributes, productID);
                    newSKUs.push(sku);
                }catch(error){
                    debug('Error creating a sku for product', error);
                    return reject(error);
                }
            }
            return resolve(newSKUs);
        });
    }

    [_createSKU](id, active, price, quantity, attributes, productID){
        const sku = {
            id: `sku_${id}`,
            currency: 'USD',
            inventory: {
                type: 'finite',
                quantity: quantity,
            },
            price: price,
            product: productID,
            active: active,
            attributes: attributes
        };
        return sku;
    }

    [_saveProductToStripe](product){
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

    [_updateProductToStripe](product){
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

    [_saveSKUToStripe](sku){
        return new Promise(async (resolve, reject) => {
            try{
                const newSKU = await this.stripe.skus.create(sku);
                return resolve(newSKU);
            }catch(error){
                debug('Error saving new sku', error);
                return reject(error);
            }
            
        });
    }

    [_updateSKUToStripe](sku){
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