'use strict'

const debug = require('debug')('laughlete:mongoStripeHelper:stripeHelper');
const _ = require('lodash');
const Product = require('./Product');
const Boom = require('@hapi/boom');
const ErrorHandler = require('./ErrorHandler');
const config = require('config');
const moment = require('moment');
/**Private Functions */

const _deleteOrDeactiveteStripeProduct = Symbol('deleteOrDeactiveteStripeProduct');
const _getStripeProduct = Symbol('getStripeProduct');


//************************** */

class StripeHelper {

    constructor(params){
        this.stripeToken = params.stripeToken;
        this.stripeSecret = params.stripeSecret;
        this.inventoryImageBucketURL = params.inventoryImageBucketURL;

        this.orderWebhookSecret = config.get('webhooks.ordersSecrect');

        this.stripe = require('stripe')(this.stripeSecret);
        this.errorHandler = new ErrorHandler();
    }

    saveItemAndSKUs(newItem){
        return new Promise(async (resolve, reject) => {
            //Laughlete Products that contain multiple colors are saved as seperate products in Stripe

            try{
                // for(let i = 0; i < newItem.colors.length; i++){
                //     console.log(newItem.colors[i]);
                // }
                const product = new Product(newItem, this.stripe);

                /**Returns an array of Stripe SKUs*/
                const skus = await product.createSKUs();
                const stripeProduct = await product.createStripeProduct();
                await product.saveProductToStripe();

                return resolve({product: stripeProduct, skus: skus});

            }catch(error){
                return reject(error);
            }
        })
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

    deleteDeactivateProduct(productID){
        return new Promise(async (resolve, reject) => {
            if(!productID) return reject('missing parameter: productID');

            try{
                const product = new Product({id: productID}, this.stripe);
                const result = await product.deleteDeactivate();
                return resolve(result);
            }catch(error) {
                debug('Error deleting/deactivating product', error);
                return reject(error);
            }
        });
    }

    [_getStripeProduct](productID){
        return new Promise(async (resolve, reject) => {
            try{
                const stripeProduct = await this.stripe.products.retrieve(productID);
                debug('stripe product', stripeProduct);
            }catch(error){
                debug('Error getting Stripe product', error);
                return reject(error);
            }
        })
    }

    /**
     * Creates a Stripe Order object
     * @param {Object} formattedOrderRequest 
     */
    getStripeOrder(formattedOrderRequest){
        return new Promise(async (resolve, reject) => {
            try{
                const order = await this.stripe.orders.create(formattedOrderRequest);
                debug(order);
                return resolve(order);
            }catch(stripeError){
                debug('Error creating Stripe Order', stripeError);
                const errorMessage = this.errorHandler.handleError(stripeError);
                return reject(errorMessage);
            }
        })
    }

    

    // [_deleteOrDeactiveteStripeProduct](product){
    //     return new Promise(async (resolve, reject) =>{
    //         try{
    //             await this.stripe.products.del(product.id);
    //             return resolve();
    //         }catch(error){
    //             debug('Could not delete product', error);
    //             //TODO if can't delete because SKU has been used deactivate here
    //             return reject(error);
    //         }
    //     });
    // }

    

    updateOrderShippingMethod(orderID, shippingMethodID) {
        return new Promise(async (resolve, reject) => {
            try{
                const updatedOrder = await this.stripe.orders.update(orderID, {selected_shipping_method: shippingMethodID});
                return resolve(updatedOrder);
            }catch(error){
                return reject(error);
            }
            
        });
    }

    cancelOrder(orderID){
        return new Promise(async (resolve, reject) => {
            try{
                const canceledOrder = await this.stripe.orders.update(orderID, {status: 'canceled'});
                return resolve(canceledOrder);
            }catch(error){
                if(error.statusCode === 404){
                    debug('Order does not exist', orderID);
                    return resolve(null);
                }
                debug(error);
                return reject();
            }
        });
    }

    retrieveStripeOrder(orderID, callback){
        this.stripe.orders.retrieve(orderID, (error, order) => {
            if(error) {
                debug('Tried deleting an order that doesn\'t exist');
                return callback(error);
            } 
            return callback(null, order);
        })
    }

    purchaseOrder(orderID){
        return new Promise(async (resolve, reject) => {
            try{
                const response = await this.stripe.orders.pay(orderID);
                debug('Payment successful!', response);
                return resolve(response);
            }catch(error){
                debug('Payment failed', error);
                return reject(error);
            }
        })
    }

    verifyWebhookPayload(body, sig){
        return new Promise(async (resolve, reject) => {
            try{
                const result = await this.stripe.webhooks.constructEvent(body, sig, this.orderWebhookSecret);
                debug('Payload verified successfully', result);
                return resolve(result);
            }catch(error){
                debug('Could not verify webhook payload');
                return reject(error);
            }
            
        });
    }

    _extractShippingFromContactInfo(contactInfoData){
        let shipping = {
            address: {
                line1: (contactInfoData.address1) ? contactInfoData.address1 : '',
                city: (contactInfoData.city) ? contactInfoData.city : '',
                country: (contactInfoData.country) ? contactInfoData.country : '',
                line2: (contactInfoData.address2) ? contactInfoData.address2 : '',
                postal_code: (contactInfoData.zip) ? contactInfoData.zip : '',
                state: (contactInfoData.state) ? contactInfoData.state : '',
            },
            name: contactInfoData.name,
            phone: contactInfoData.phone
        }
        return shipping;
    }

    /**
     * 
     * @param {*} contactInfoData 
     */
    createStripeCustomer(contactInfoData){
        return new Promise(async (resolve, reject) => {
            try{
                debug(contactInfoData);
                const shipping = this._extractShippingFromContactInfo(contactInfoData);

                const payload = {
                    email: contactInfoData.email,
                    shipping: shipping,
                    name: contactInfoData.name,
                    phone: contactInfoData.phone,
                }
                const stripeUser = await this.stripe.customers.create(payload);
                return resolve(stripeUser);
            }catch(error){
                debug('Unable to create Stripe Customer', error);
                return reject();
            }
        });
    }

    updateStripeCustomer(id, fields){
        return new Promise(async (resolve, reject) => {
            try{
                const updatedCustomer = await this.stripe.customers.update(id, fields);
                return resolve(updatedCustomer);
            }catch(error){
                debug('Unable to update stripeCustomer', error);
                return reject(error);
            }
        });
    }

    updateStripeCustomerShipping(id, contactInfoData){
        return new Promise(async (resolve, reject) => {
            try{
                debug(contactInfoData);
                const shipping = this._extractShippingFromContactInfo(contactInfoData);
                const updatedCustomer = await this.updateStripeCustomer(id, {shipping: shipping, email: contactInfoData.email});
                return resolve(updatedCustomer);
            }catch(error){
                debug('Error updating stripeCustomer shipping', error);
                return reject(error);
            }
        });
    }

    fetchStripeCustomer(id){
        return new Promise(async (resolve, reject) => {
            try{
                const stripeCustomer = await this.stripe.customers.retrieve(id);
                return resolve(stripeCustomer);
            }catch(error){
                debug('Unable to fetch Stripe Customer', error);
                return reject(error);
            }
        });
    }

    saveCoupon(coupon){
        return new Promise(async (resolve, reject) => {
            try{
                for(let name in coupon){
                    if(coupon[name] === '' || coupon[name] === null || coupon[name] === undefined){
                        delete coupon[name];
                    }
                }
                if(coupon.redeem_by){
                    coupon.redeem_by = parseInt(moment(coupon.redeem_by).format('x'))/1000;
                }
                if(coupon.amount_off){
                    coupon.currency = 'USD';
                }
                const savedCoupon = await this.stripe.coupons.create(coupon);
                return resolve(savedCoupon);
            }catch(error){
                debug('Unable to save coupon', error);
                return reject(error);
            }
        })
    }


    getAllCoupons(){
        return new Promise(async (resolve, reject) => {
            try{
                const coupons = await this.stripe.coupons.list();
                return resolve(coupons.data);
            }catch(error){
                debug('Unable to fetch coupons', error);
                return reject(error);
            }
        })
    }

    getCoupon(couponID){
        return new Promise(async (resolve, reject) => {
            try{
                const coupon = await this.stripe.coupons.retrieve(couponID);
                return resolve(coupon);
            }catch(error){
                debug('Unable to fetch coupon', error);
                return reject(error);
            }
        });
    }

    updateOrderCoupon(orderID, couponID){
        return new Promise(async (resolve, reject) => {
            try{
                const order = await this.stripe.orders.retrieve(orderID);
                console.log(order);
                for(let i in order.items){
                    const item = order.items[i];
                    if(item.type === 'discount'){
                        if(item.parent === couponID){
                            //Already using coupon. can't use again.
                            return reject(new Error('Already applied coupon'));
                        }
                    }
                }
                const updatedOrder = await this.stripe.orders.update(orderID, {coupon: couponID});
                return resolve(updatedOrder);
            }catch(error){
                debug('Error updating order coupon', error);
                return reject(error);
            }
        })
    }



    


    

    
}

module.exports = StripeHelper;