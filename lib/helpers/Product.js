'use strict'

const debug = require('debug')('laughlete:mongoStripeHandler:Product');
const config = require('config');

const _laughleteToStripeSKUGenerator = Symbol('laughleteToStripeProductGenerator');
const _createSKUsBySize = Symbol('createProductsBySize');
const _createSKU = Symbol('createSKUForProduct');
const _stripifyProduct = Symbol('stripifyProduct');
const _saveOrUpdateStripeProduct = Symbol('saveOrUpdateStripeProduct');
const _saveProductToStripe = Symbol('saveProductToStripe');
const _updateProductToStripe = Symbol('updateProductToStripe');
const _deleteOrDeactivateSKU = Symbol('deleteOrDeactivateSKU');
const _purgeStripe = Symbol('purgeStripe');
const _getProductsSKUs = Symbol('getProductsSKUs');
const _saveOrUpdateStripeSKU = Symbol('saveOrUpdateStripeSKU');
const _saveUpdateSKUS = Symbol('saveUpdateSKUS');
const _saveSKUToStripe = Symbol('saveSKUToStripe');
const _updateSKUToStripe = Symbol('updateSKUToStripe');
const _retrieveStripeProduct = Symbol('retrieveStripeProduct');
const _deleteOrDeactivateStripeProduct = Symbol('deleteOrDeactivateProduct');
const _getPackageDimsions = Symbol('getPackageDimsions');

const SIZE_WEIGHTS = require('../Constants').SIZE_WEIGHTS;

class Product{
    constructor(laughleteProduct, stripe){
        if(!laughleteProduct && !stripe) throw new Error('missing params: laughleteProduct and/or stripe');
        this.stripe = stripe;
        this.laughleteProduct = laughleteProduct;
        this.packageDimensions = laughleteProduct.packageDimensions;
        this.skus = null;
        this.stripeProduct = null;
        this.inventoryImageBucketURL = (config.get('aws.inventoryImageBucketURL')) ? config.get('aws.inventoryImageBucketURL') : '';
    }

    async createSKUs(){
        return new Promise(async (resolve, reject) => {
            try{
                if(this.skus === null){
                    const skus = await this[_laughleteToStripeSKUGenerator](this.laughleteProduct);
                    this.skus = skus;
                }
                return resolve(this.skus);
            }catch(error){
                debug('error creating skus', error);
                return reject(error);
            }
        })
        
        
    }

    async createStripeProduct(){
        if(this.stripeProduct === null){
            const stripeProduct = await this[_stripifyProduct](this.laughleteProduct);
            this.stripeProduct = stripeProduct;
            return stripeProduct;
        }else{
            return this.stripeProduct;
        }
    }

    async saveProductToStripe(){
        return new Promise(async (resolve, reject) => {
            try{
                await this[_saveOrUpdateStripeProduct](this.stripeProduct);
                await this[_purgeStripe]();
                await this[_saveUpdateSKUS]();
                return resolve();
            }catch(error){
                debug('Error saving stripe product', error);
                return reject(error);
            }
        })
    }

    /**
     * Returns the stripe producted if deleted/deactivated, returns null if object didn't exist.
     * Throws error is object exists but can't be deleted/deactivated
     */
    async deleteDeactivate(){
        return new Promise(async (resolve, reject) => {
            try{
                if(!this.laughleteProduct) return reject('Object needs a private laughleteProduct');

                this.stripeProduct = await this[_retrieveStripeProduct]();
                if(!this.stripeProduct) return resolve(null);
                
                this.skus = await this[_getProductsSKUs](this.stripeProduct);

                //Counts SKUs that were deactivated instead of deleted (previously purchased SKUs can only be deactivated)
                let count = 0;
    
                let requests = this.skus.reduce((promiseChain, sku) => {
                    return promiseChain.then(() => new Promise(async (resolve, reject) => {
                        try{
                            //Attempt to delete product's sku, if failed, try deactivating it, if that fails, it's used by another product or order
                            const deactivatedSKU = await this[_deleteOrDeactivateSKU](sku);
                            if(deactivatedSKU) count++;
                            
                            return resolve();
                        }catch(error2){
                            debug('Error deleting/deactivating product\'s sku', error2);
                            return reject(error2);
                        }
                        
                    }));
                }, Promise.resolve());
    
                await requests;

                const product = await this[_deleteOrDeactivateStripeProduct]();

                if(product){
                    debug(`Product deactivated instead of deleted, has ${count} SKUs that have been deactivated`);
                    return resolve({success: true, status: 'deactivated'});
                }
                return resolve({success: true, status: 'deleted'});
            }catch(error){
                debug('Error deleting product and or skus', error);
                return reject(error);
            }
            
        });
    }

    [_retrieveStripeProduct](){
        return new Promise(async (resolve, reject) => {
            if(this.laughleteProduct){
                if(this.laughleteProduct.id){
                    try{
                
                        this.stripeProduct = await this.stripe.products.retrieve(this.laughleteProduct.id);
                        
                        debug('fetched stripeProduct');
                        return resolve(this.stripeProduct);
                    }catch(error){
                        if(error.statusCode === 404){
                            debug('StripeProduct does not exist');
                            return resolve(null);
                        }else{
                            debug('Error fetching stripeProduct', error);
                            return reject()
                        }
                        
                    }
                }
            }
            return reject('Product is mising laughleteProduct.id, cannot fetch stripeProduct without this');
        });
    }

    //Create SKUs from Laughlete objects as per https://stripe.com/docs/api/products/create
    [_laughleteToStripeSKUGenerator](laughleteItem){
        return new Promise(async (resolve, reject) => {
            if(!laughleteItem.colors) return reject(new boom('Item can\'t be saved to Stripe: missing colors'));

            let newSKUs = [];
            debug('Laughlete item', laughleteItem);
            const itemCategories = (laughleteItem.categories) ? laughleteItem.categories.join('|') : '';

            //Process each color seperately
            let requests = laughleteItem.colors.reduce((promiseChain, color) => {
                return promiseChain.then(() => new Promise(async (resolve) => {
                    //Push current color's first image into array 
                    let imageURL;
                    if(color.croppedImages){
                        if(color.croppedImages.length){
                            const imageID = color.croppedImages[0].id;
                            imageURL = `${this.inventoryImageBucketURL}${laughleteItem.id}-${imageID}.jpg`;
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
                        const skusForCurSize = await this[_createSKUsBySize](newItemID, color.active, laughleteItem.price, color.sizeAmounts, attributes, laughleteItem.id, imageURL);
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
    [_createSKUsBySize](idSize, active, price, sizeAmounts, attributes, productID, imageURL){
        return new Promise(async (resolve, reject) => {
            let newSKUs = [];
            for(let size in sizeAmounts){
                const skuID = `${idSize}-${size}`;
                attributes.size = size;
                const package_dimensions = await this[_getPackageDimsions](size);

                try{
                    const sku = this[_createSKU](skuID, active, price, sizeAmounts[size], attributes, productID, imageURL, package_dimensions);
                    newSKUs.push(sku);
                }catch(error){
                    debug('Error creating a sku for product', error);
                    return reject(error);
                }
            }
            return resolve(newSKUs);
        });
    }

    [_getPackageDimsions](size){
        return new Promise((resolve, reject) => {
            try{
                if(size === 'xSmall'){
                    return resolve(this.packageDimensions[SIZE_WEIGHTS.X_SMALL_ROW]);
                } else if(size === 'small') {
                    return resolve(this.packageDimensions[SIZE_WEIGHTS.SMALL_ROW]);
                } else if(size === 'medium') {
                    return resolve(this.packageDimensions[SIZE_WEIGHTS.MEDIUM_ROW]);
                } else if(size === 'large') {
                    return resolve(this.packageDimensions[SIZE_WEIGHTS.LARGE_ROW]);
                } else if(size === 'xLarge') {
                    return resolve(this.packageDimensions[SIZE_WEIGHTS.X_LARGE_ROW]);
                }
            }catch(error){
                return reject(error);
            }
            
            reject('Invalid size or packageDimensions array');
        });
    }

    [_createSKU](id, active, price, quantity, attributes, productID, imageURL, package_dimensions){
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
            attributes: attributes,
            image: imageURL,
            package_dimensions: {
                height: parseFloat(package_dimensions[SIZE_WEIGHTS.HEIGHT_COL]).toFixed(2),
                length: parseFloat(package_dimensions[SIZE_WEIGHTS.LENGTH_COL]).toFixed(2),
                weight: parseFloat(package_dimensions[SIZE_WEIGHTS.WEIGHT_COL]).toFixed(2),
                width: parseFloat(package_dimensions[SIZE_WEIGHTS.WIDTH_COL]).toFixed(2),
            }
        };
        return sku;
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

    //****************************************************************** */

    /**
     * Upon saving an item, if previously saved colors are not being saved, they are removed/deactivated
     */
    [_purgeStripe](stripifiedProduct, skusBeingSaved){
        return new Promise(async (resolve, reject) => {
            try{
                //First ensure Stripified Product and SKUs have been generated
                if(this.stripeProduct === null) await this.createStripeProduct();
                if(this.skus === null) await this.getSKUs();

                const productSKUs = await this[_getProductsSKUs](this.stripeProduct);
                const newSKUIDs = this.skus.map(sku => sku.id);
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

    /**
     * 
     * @param {Object} sku SKU object to delete (can be object with id field only)
     */
    [_deleteOrDeactivateSKU](sku){
        return new Promise(async (resolve, reject) => {
            try{
                await this.stripe.skus.del(sku.id);
                return resolve();
            }catch(error){
                debug('Error deleting sku', error);
                if(error){
                    if(error.rawType === 'invalid_request_error'){
                        try{
                            const deactivatedSKU = await this.stripe.skus.update(sku.id, {active: false});
                            return resolve(deactivatedSKU);
                        }catch(error){
                            debug('Unable to deactivate SKU', error);
                            return resolve(null);
                        }
                        
                    }
                }
                return reject(error);
                //TODO test this once a sku has been used, rather than delete it deactivate it

            }
        })
    }

    /**
     * Delete's current Product from Stripe. If deactivated instead then deactivated product is returned, null if deleted
     */
    [_deleteOrDeactivateStripeProduct](){
        return new Promise(async (resolve, reject) => {
            try{
                await this.stripe.products.del(this.laughleteProduct.id);
                return resolve();
            }catch(error){
                if(error){
                    if(error.rawType === 'invalid_request_error'){
                        try{
                            const deactivatedProduct = await this.stripe.products.update(this.laughleteProduct.id, {active: false});
                            return resolve(deactivatedProduct);
                        }catch(error){
                            debug('Unable to deactivate product', error);
                            return resolve(error);
                        }
                        
                    }
                }
                debug('Error deleting stripe product', error);
                return reject(error);
            }
        });
    }

    [_saveUpdateSKUS](){
        return new Promise(async (resolve, reject) => {
            try{
                let requests = this.skus.reduce((promiseChain, sku) => {
                    return promiseChain.then(() => new Promise(async (resolve, reject) => {
                        try{
                            await this[_saveOrUpdateStripeSKU](sku);
                            return resolve();
                        }catch(error){
                            debug('Error saving/updating product/sku', error);
                            return reject(error);
                        }
                        
                    }));
                }, Promise.resolve());

                await requests;

                return resolve();
            }catch(error){
                debug('Error saving/updating SKUs', error);
                return reject(error);
            }
        });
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

module.exports = Product;