'use strict'

const Joi = require('@hapi/joi');
const AWS = require('aws-sdk');
const config = require('config');
const moment = require('moment');
const EventEmitter = require('events');
const mongoose = require('mongoose');
const StripeHelper = require('./helpers/stripeHelper');
const Schemas = require('./Schemas');
const StripeCustomer = require('./helpers/StripeCustomer');
const ShoppingCart = require('./helpers/ShoppingCart');
const Order = require('./helpers/Order');
const debug = require('debug')('laughlete:mongoStripeHandler:mongoStripeHandler');
const Boom = require('@hapi/boom');
const OrderPubSub = require('./helpers/OrderPubSub');
const axios = require('axios');

//saving schema
const schema = Joi.object().keys({
    id: Joi.string().required(),
    name: Joi.string().required(),
    active: Joi.bool().required(),
    categories: Joi.array().required(),
    price: Joi.number().required(),
    colors: Joi.array().required(),
    cut: Joi.string().required(),
    descriptionShort: Joi.string().max(100).allow('').allow(null),
    descriptionLong: Joi.string().max(800).allow('').allow(null),
    detailsCare: Joi.object(),
    packageDimensions: Joi.array().required()
});

/** Models */

/********* */

class MongoStripeHandler extends EventEmitter {

    init() {
        this.dbConnectString = (config.get('db.uri')) ? config.get('db.uri') : '';

        this.stripeToken = (config.get('stripe.token')) ? config.get('stripe.token') : '';
        this.stripeSecret = (config.get('stripe.secret')) ? config.get('stripe.secret') : '';

        this.s3Access = (config.get('aws.inventoryAccess')) ? config.get('aws.inventoryAccess') : '';
        this.s3Secret = (config.get('aws.inventorySecret')) ? config.get('aws.inventorySecret') : '';
        this.region = (config.get('aws.region')) ? config.get('aws.region') : '';
        this.inventoryImageBucketURL = (config.get('aws.inventoryImageBucketURL')) ? config.get('aws.inventoryImageBucketURL') : '';
        this.stripeHelper = new StripeHelper({stripeToken: this.stripeToken, stripeSecret: this.stripeSecret, inventoryImageBucketURL: this.inventoryImageBucketURL});
        this.schemas = Schemas;
        

        const db = mongoose.connection;
        
        db.on('error', function(err) {
            console.error.bind(console, 'connection error:');
            this.emit('error', err);
        }.bind(this));
        db.once('open', function() {
            this.Models = require('./models')(db);
            //this.inventory = require('./models/Inventory')(db);
            this.inventoryHelper = require('./helpers/inventoryHelper')(this.Models.Inventory);
            this.customerHelper = require('./helpers/customerHelper')(this.Models.Customer);

            if(this.dbConnectString && this.stripeToken && this.stripeSecret &&
                this.s3Access && this.s3Secret && this.region && this.inventoryImageBucketURL){
                    this.OrderPubSub = new OrderPubSub();
                    this.OrderPubSub.init();
                    this.OrderPubSub.on('ready', () => {
                        debug('RedisHelper is ready!')
                        this.emit('ready');

                        this.OrderPubSub.on('orderCanceled', this.cancelOrder.bind(this));
                    });
                    this.OrderPubSub.pub.on('error', (error) => {
                        console.log(error);
                        this.emit('error', error);
                    }); 
                    
            }else {
                this.emit('error', '');
            }
        }.bind(this));

        

        mongoose.connect(this.dbConnectString, {useNewUrlParser: true});
        mongoose.set('useCreateIndex', true);
        
    }

    /**
     * Saves a single Laughlete item as multiple items in Stripe, split apart by color and size
     * @param {*} itemToSave A Laughlete Product item
     */
    saveUpdateProduct(itemToSave) {
        return new Promise((resolve, reject) => {
            const result = Joi.validate(itemToSave, schema);
            if(result.error) {
                return reject(Boom.badRequest(result.error.message));
            }
            const newItem = result.value;
    
            this.Models.Inventory.findOne({id: newItem.id}, async (err, item) => {
                if(err) {return reject(err);}
                
                if(item) { //Update item here
                    const toUpdateItem = {
                        id: newItem.id,
                        name: newItem.name,
                        active: newItem.active,
                        descriptionShort: newItem.descriptionShort,
                        descriptionLong: newItem.descriptionLong,
                        price: newItem.price,
                        categories: newItem.categories,
                        colors: newItem.colors,
                        cut: newItem.cut,
                        detailsCare: newItem.detailsCare,
                        packageDimensions: newItem.packageDimensions
                    };
                    try{
                        await this.inventoryHelper.removeDeletedImagesFromS3(newItem.id, newItem.colors);
                    }catch(error){
                        console.log(error);
                    }
                    
                    this.Models.Inventory.findOneAndUpdate({id: newItem.id}, toUpdateItem, {upsert: true}, async function (err, updatedItem) {
                        try{
                            const updatedItem = await this.stripeHelper.saveItemAndSKUs(toUpdateItem);
                            debug('Updated item', updatedItem);
                        }catch(error){
                            console.error('Failed updating item to Stripe', error);
                        }
                        return resolve(updatedItem);
                    }.bind(this));
                } else {//create new item
                    const newInventory = new this.Models.Inventory({
                        id: newItem.id,
                        name: newItem.name,
                        active: newItem.active,
                        descriptionShort: newItem.descriptionShort,
                        descriptionLong: newItem.descriptionLong,
                        price: newItem.price,
                        categories: newItem.categories,
                        colors: newItem.colors,
                        cut: newItem.cut,
                        detailsCare: newItem.detailsCare,
                        packageDimensions: newItem.packageDimensions,
                        dateCreated: new Date(),
                    });
                    newInventory.save(async function(err, newItem){//Save to our DB
                        if(err) {
                            return reject(err);
                        }
                        try{
                            await this.stripeHelper.saveItemAndSKUs(newItem);
                        }catch(error){
                            console.error('Failed updating item to Stripe', error);
                        }
                        
                        return resolve(newItem);
                    }.bind(this));
                }
            });
        });
    };

    deleteDeactivateProduct(productID){
        return new Promise(async (resolve, reject) => {
            try{
                const result = await this.stripeHelper.deleteDeactivateProduct(productID);
                if(!result){
                    debug('Item not found in Stripe, proceed to delete', result);
                    await this.inventoryHelper.deleteAllImages(productID);
                    await this.Models.Inventory.remove({id: productID});
                    return resolve();
                }else if(result.status === 'deactivated'){
                    const product = await this.Models.Inventory.update({id: productID}, {$set: {active: false, "colors.$[].active": false}});
                    debug('Deactivated Product and SKUs', product);
                    return resolve(result);
                }else if(result.status === 'deleted'){
                    await this.inventoryHelper.deleteAllImages(productID);
                    await this.Models.Inventory.remove({id: productID});
                    return resolve();
                }else{
                    debug('something went wrong deleting Product');
                    return reject('something went wrong deleting Product');
                }
                
            }catch(error){
                debug('Failed deleting/deactivating product', productID, error);
                return reject(error);
            }
        });
    }

    verifyItemsExistInStripe(items){
        return new Promise((resolve, reject) => {
            return resolve(true);
        });
    }

    /**
     * Queries own DB for user, if not found creates one.
     * @param {*} contactInfoData 
     */
    createStripeCustomer(contactInfoData) {
        return new Promise(async (resolve, reject) => {
            try{
                const customer = await this.customerHelper.getCustomer(contactInfoData.email);
                let stripeCustomer;
                //create stripe customer and laughlete customer (customer)
                if(!customer){
                    stripeCustomer = await this.stripeHelper.createStripeCustomer(contactInfoData);
                    await this.customerHelper.createCustomer({
                        stripe: stripeCustomer,
                        fullName: contactInfoData.name,
                        email: contactInfoData.email,

                    });
                }else if(customer.stripe){//customer may have typed in a different shipping address, update customer objects
                    const previousStripeCustomer = customer.stripe;
                    stripeCustomer = await this.stripeHelper.fetchStripeCustomer(previousStripeCustomer.id);//verify stripe customer still exists
                    if(!stripeCustomer || stripeCustomer.deleted){
                        stripeCustomer = await this.stripeHelper.createStripeCustomer(contactInfoData);
                    }
                    const updatedStripeCustomer = await this.stripeHelper.updateStripeCustomerShipping(stripeCustomer.id, contactInfoData);
                    await this.customerHelper.updateCustomer(contactInfoData.email, {stripe: updatedStripeCustomer, email: contactInfoData.email});
                  
                    
                }else{
                    //create stripeCustomer and save to DB
                    stripeCustomer = await this.stripeHelper.createStripeCustomer(contactInfoData);
                    await this.customerHelper.updateCustomer(contactInfoData.email, {stripe: stripeCustomer});
                }

                
                 
                //const contactInfo = new StripeCustomer(contactInfoData);
                return resolve(stripeCustomer);
            }catch(error){
                debug('Failed to create contactInfo', error);
                return reject(error);
            }
        })
    }



    createShoppingCart(itemsInCart) {
        return new Promise((resolve, reject) => {
            try{
                const result = Joi.validate(itemsInCart, Schemas.itemsInCartSchema);
                if(result.error) {
                    debug('Error creating shoppingCart', result.error);
                    return reject(result.error);
                }
                const shoppingCart = new ShoppingCart(itemsInCart);
                if(!shoppingCart) return reject('Shopping cart could not be created');
                return resolve(shoppingCart);
            }catch(error){
                return reject(error);
            }
        })
    }

    /**
     * 
     * @param {Object} stripeCustomer 
     * @param {ShoppingCart} shoppingCart 
     */
    createOrder(stripeCustomer, shoppingCart) {
        return new Promise((resolve, reject) => {
            try{


                if(!(ShoppingCart.prototype.isPrototypeOf(shoppingCart))){
                    return reject('Parameters are not correct type');
                }
                const order = new Order(stripeCustomer, shoppingCart, this.stripeHelper);
                return resolve(order);
            }catch(error){
                return reject(error);
            }
            
        });
    }

    updateOrderShippingMethod(orderID, shippingMethodID) {
        return new Promise(async (resolve, reject) => {
            try{
                const updatedOrder = await this.stripeHelper.updateOrderShippingMethod(orderID, shippingMethodID);
                return resolve(updatedOrder);
            }catch(error){
                return reject(error);
            }
        });
    }

    updateOrderCoupon(orderID, couponID){
        return new Promise(async (resolve, reject) => {
            try{
                const updatedOrder = await this.stripeHelper.updateOrderCoupon(orderID, couponID);
                return resolve(updatedOrder);
            }catch(error){
                return reject(error);
            }
        });
    }

    getCoupon(couponID){
        return new Promise(async (resolve, reject) => {
            try{
                const coupon = await this.stripeHelper.getCoupon(couponID);
                return resolve(coupon);
            }catch(error){
                return reject(error);
            }
        });
    }

    sortShippingMethodsByPrice(shippingMethodsArray) {
        return new Promise((resolve, reject) => {
            if(shippingMethodsArray.length === 0){
                return resolve(null);
            }else if(shippingMethodsArray.length === 1){
                shippingMethodsArray[0].key = shippingMethodsArray[0].id;
                return resolve(shippingMethodsArray);
            }else{
                const orderedShippingMethods = shippingMethodsArray.sort((shippingA, shippingB) => {
                    return shippingA.amount > shippingB.amount;
                });

                debug('after soring', orderedShippingMethods);
                return resolve(orderedShippingMethods);
            }
        });
    }


    cacheOrder(key, stripeOrder){
        return new Promise(async (resolve, reject) => {
            try{
                await this.OrderPubSub.cacheOrder(key, JSON.stringify(stripeOrder));
                return resolve();
            }catch(error){
                return reject(error);
            }
        });
    }

    /**
     * Checks the order status, only cancels the order if the order's status is set as `created`
     * @param {*} orderID 
     */
    cancelOrder(orderID){
        this.stripeHelper.retrieveStripeOrder(orderID, (error, order) => {
            if(error) return debug(error);
            if(order.status === 'created'){
                this.stripeHelper.cancelOrder(orderID).then((canceledOrder) => {
                    debug('Order canceled', canceledOrder)
                }).catch((error) => {
                    debug('Error canceling order', error);
                });
            }
        });

            
       
    }

    /**
     * Uses the passed in parameters grab the order from cache, verifies, then proceeds to make a Stripe payment
     * @param {*} token Payment token (generated by Stripe using user's payment info)
     * @param {*} orderID ID or order previously created
     */
    purchaseOrder(token, orderID, email){
        return new Promise(async (resolve, reject) => {
            try{
                
                const order = JSON.parse(await this.OrderPubSub.verifyOrder(orderID));
                const stripeCustomer = await this.stripeHelper.fetchStripeCustomer(order.customer);
                const updatedStripeCustomer = await this.stripeHelper.updateStripeCustomer(stripeCustomer.id, {source: token});
                const result = await this.stripeHelper.purchaseOrder(orderID, email);
                await this.customerHelper.updateCustomer(stripeCustomer.email, {stripe: updatedStripeCustomer});
                
                
                return resolve(result);
            }catch(error){
                return reject(error);
            }
        })
    }

    handleWebhook(req){
        return new Promise( async (resolve) => {
            try{
                let body;
                const sig = req.headers['stripe-signature'];
                body = await this.stripeHelper.verifyWebhookPayload(req.body, sig);

                switch(body.type){
                    case 'sku.updated':
                        try{
                            const data  = await this.inventoryHelper.updateInventoryItem(body.data.object, body.data.previous_attributes);
                            if(data.quantity <= 5){
                                //send message to stripe saying inventory count is low
                                const message = `Product *${data.savedProduct.name}* with id *${body.data.object.id}* \n`  + 
                                `cut: *${data.savedProduct.cut}*\n` +
                                `only has *${data.quantity}* remaining.\n -the Red Head\n` +
                                `------------------------------------`;
                                const webhookURL = config.get('webhooks.stockWebhookURL');
                                await axios.post(webhookURL, {text: message});
                            }
                            return resolve(data.savedProduct);
                        }catch(error){
                            debug('Error trying to update Laughlete inventory object', error);
                            return resolve();
                        }
                        console.log('update sku');
                        return resolve();
                    case 'product.updated':
                        const updatedProduct = await this.inventoryHelper.updateProductViaWebhook(body.data.object, body.data.previous_attributes);//??
                        return resolve();
                    case 'order.created':
                        console.log('order created');
                        return resolve();
                    case 'charge.succeeded':
                        try{
                            let message = `Order for amount of *${new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'}).format(body.data.object.amount/100)}* placed at *${moment.unix(body.data.object.created).format('LLLL')}*\n` +
                            `Risk Level: *${body.data.object.outcome.risk_level}*   Risk Score: *${body.data.object.outcome.risk_score}*\n` +
                            `Description: *${body.data.object.description}*\n` + 
                            `---------------------------------------------------------`;
                            const webhookURL = config.get('webhooks.orders');
                            await axios.post(webhookURL, {text: message});
                        }catch(error){
                            debug('Error sending hook to Slack', error);
                        }
                        return resolve();
                    case 'order.payment_succeeded':
                        console.log('order.payment_succeeded');
                        //update number sold in DB
                        await this.inventoryHelper.updateSellCounts(body.data.object.items);
                        return resolve();
                    case 'order.updated':
                        console.log('order updated');
                        return resolve();
                    default:
                        return resolve();
                }
            }catch(error){
                debug('Error handling webhook');
                return resolve();
            }
            
        });
    }

    /**
     * Returns active products in category
     * @param {*} category 
     */
    getProductsByCategory(category, subcategory){
        return new Promise(async (resolve, reject) => {
            if(category === null){
                debug('Category parameter missing');
                return reject('Missing category');
            }
            
            category = category.toLowerCase();
            const categoryRegex = new RegExp(`.*^${category}.*`, 'i');//case insensetive 
            try{
                let products;
                if(category === 'the_whole_shebang'){
                    products = await this.Models.Inventory.find({active: true}).lean().exec();
                }else if(category === 'mens' || category === 'womens'){
                    if(subcategory){
                        subcategory = subcategory.toLowerCase();
                        const subRegex = new RegExp(`.*^${category}.*${subcategory}.*`, 'i');
                        products = await this.Models.Inventory.find({active: true, cut: subRegex}).lean().exec();
                    }else{
                        products = await this.Models.Inventory.find({active: true, cut: categoryRegex}).lean().exec();
                    }
                }else{
                    if(subcategory){//Want a certain cut within a category
                        subcategory = subcategory.toLowerCase();
                        const subRegex = new RegExp(`.*${subcategory}.*`, 'i');
                        products = await this.Models.Inventory.find({active: true, cut: subRegex}).where('categories').in([categoryRegex]).lean().exec();
                    }else{
                        products = await this.Models.Inventory.find({active: true}).where('categories').in([categoryRegex]).lean().exec();
                    }
                    
                }
                
                const sorted = await this.inventoryHelper.sortProducts(products);


                return resolve(sorted);
            }catch(error){
                const message = 'Error getting product categories';
                debug(message, error);
                return reject(message);
            }

            
        });
    }

    getProductByID(productID){
        return new Promise(async (resolve, reject) => {
            try{
                const product = await this.Models.Inventory.findOne({id: productID}).lean();
                return resolve(product);
            }catch(error){
                debug('Error fetching product from DB', error);
                return reject(error);
            }
        });
    }

    verifyRecaptcha(response, remoteIP){
        return new Promise(async (resolve, reject) => {
            try{
                const url = config.get('google.recaptchaURL');
                const secret = config.get('google.recaptchaSecret');
                const params = new URLSearchParams();
                params.append('secret', secret);
                params.append('response', response);
                params.append('remoteip', remoteIP);
                const result = await axios.post(url, params, {
                    headers: {
                        'Content-Type': 'application/x-www-form-urlencoded'
                      }
                });
                if(result.data.success){
                    return resolve(true);
                }else{
                    debug('Captcha failed verification');
                    return reject();
                }
            }catch(error){
                debug('Error verifying reCaptcha', error);
                return reject(error);
            }
        });
    }

    saveMessage(email, name, subject, message, ip){
        return new Promise(async (resolve, reject) => {
            try{
                const date = moment().format('YYYY-MM-DD mm:SS');
                await this.Models.Message.create({email: email, name: name, subject: subject, message: message, date: date, ip: ip, resolved: false});


                const webhookMessage = `*${date}*\n` +
                `New message from *${name}*  *${email}*\n` +
                `subject: *${subject}*\n` +
                `${message}\n` +
                `--------------------------------------------------------`;

                const webhookURL = config.get('webhooks.contactUs');
                await axios.post(webhookURL, {text: webhookMessage});
                return resolve();
            }catch(error){
                debug('Unable to save message', error);
                return reject(error);
            }
        })
    }

    signUpforNewsletter(email, ip){
        return new Promise(async (resolve, reject) => {
            try{
                await this.customerHelper.signUpforNewsletter(email, ip);
                return resolve();
            }catch(error){
                debug('Error signing up for newsletter', error);
                return reject(error);
            }
            
        });
    }

    saveCoupon(coupon){
        return new Promise(async (resolve, reject) => {
            try{
                const saveCoupon = await this.stripeHelper.saveCoupon(coupon);
                return resolve(saveCoupon);
            }catch(error){
                return reject(error);
            }
        })
    }

    getAllCoupons(){
        return new Promise(async (resolve, reject) => {
            try{
                const coupons = await this.stripeHelper.getAllCoupons();
                return resolve(coupons);
            }catch(error){
                return reject(error);
            }
        })
    }

}

module.exports = MongoStripeHandler;