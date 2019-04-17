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
                await this.purgeStripe(stripeProductsAndSKUs);
                let requests = stripeProductsAndSKUs.reduce((promiseChain, productAndSku) => {
                    return promiseChain.then(() => new Promise(async (resolve, reject) => {
                        try{
                            
                            const savedProduct = await this.saveOrUpdateStripeProduct(productAndSku.product);


                            const savedSKU = await this.saveOrUpdateStripeSKU(productAndSku.sku);
                            return resolve({product: savedProduct, SKU: savedSKU});
                        }catch(error){
                            debug('Error saving/updating product/sku', error);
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

    /**After an item has been updated, check in previous colors of producs have been removed. If so delete their SKUs and then them
     * If you can't delete them because they've had a sale made, then set them to inactive.
    */
    purgeStripe(stripeProductsAndSKUs){
        return new Promise(async (resolve, reject) => {
            try{
                //First find orphan products
                const allProducts = await this.fetchAllProducts();
                const productsBeingRemoved = await this.findProductsBeingRemoved(allProducts, stripeProductsAndSKUs);
                await this.removeDeletedProductsAndSKUs(productsBeingRemoved);
                return resolve();
            }catch(error){
                debug('Error purging items', error);
            }
        })
    }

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

    /**
     * 
     * @param {*} allProductsInStripe List of all current products in Stripe
     * @param {*} newProductsInLaughlete Of the single Laughlete product being saved, this is that
     * item's products in all sizes and colors (list of multiple Stripe products)
     */
    findProductsBeingRemoved(allProductsInStripe, newProductsAndSKUsInLaughlete){
        return new Promise((resolve, reject) => {
            try{
                const laughleteProductsUpdatedIDs = newProductsAndSKUsInLaughlete.map(productAndSKU => productAndSKU.product.id);
                debug('list of ids for products being saved', laughleteProductsUpdatedIDs);
                const productsBeingRemoved = allProductsInStripe.filter((stripeProduct) => {
                    return laughleteProductsUpdatedIDs.indexOf(stripeProduct.id) < 0;
                });
                debug('Products being removed', productsBeingRemoved.map(product => product.id));
                return resolve(productsBeingRemoved);
            }catch(error){
                debug('Error finding removed products', error);
            }
        });
    }

    removeDeletedProductsAndSKUs(productsToRemove){
        return new Promise(async (resolve, reject) => {
            try{
                let requests = productsToRemove.reduce( async (promiseChain, productToRemove) => {
                    return promiseChain.then(() => new Promise(async (resolve, reject) => {
                        try{
                            //Attempt to delete product's sku, if failed, try deactivating it, if that fails, it's used by another product
                            await this.deleteOrDeactivateStripeProductSKUs(productToRemove);
                            await this.deleteOrDeactiveteStripeProduct(productToRemove);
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
                debug('Error deleting product and sku', error);
                return reject(error);
            }
        });
    }

    deleteOrDeactivateStripeProductSKUs(product){
        return new Promise(async (resolve, reject) => {
            try{
                const productSKUs = await this.getProductsSKUs(product);
                let requests = productSKUs.reduce((promiseChain, sku) => {
                    return promiseChain.then(() => new Promise(async (resolve, reject) => {
                        try{
                            //Attempt to delete product's sku, if failed, try deactivating it, if that fails, it's used by another product
                            await this.deleteOrDeactivateSKU(sku);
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

    deleteOrDeactiveteStripeProduct(product){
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

    getProductsSKUs(product){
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

    deleteOrDeactivateSKU(sku){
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
                debug('Did not fetch old product, check if exists', error);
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
                debug('old sku exists', oldItem);
                savedSKU = await this.updateSKUToStripe(sku);
                return resolve(savedSKU);
            }catch(error){
                debug('Old sku might not exist, must check', error);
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
            debug('Laughlete item', laughleteItem);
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
                        debug('Error creating products for different sizes', error);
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
                    debug('Error creating a sku for product', error);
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