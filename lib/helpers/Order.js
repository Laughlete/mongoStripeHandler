const StripeCustomer = require('./StripeCustomer');
const ShoppingCart = require('./ShoppingCart');
const debug = require('debug')('laughlete:mongoStripeHandler:Order');

const _formatOrderRequest = Symbol('formatOrderRequest');

module.exports = class Order{
    constructor(stripeCustomer, shoppingCart, stripeHelper){
        if(!(ShoppingCart.prototype.isPrototypeOf(shoppingCart))){
            debug('Parameters are not correct type (must be StripeCustomer and ShoppingCart)');
            return undefined;
        }
        this.stripeCustomer = stripeCustomer;
        this.shoppingCart = shoppingCart
        this.stripeOrder = null;
        this.stripeHelper = stripeHelper;
    }

    getStripeOrder() {
        return new Promise(async (resolve, reject) => {
            try{
                const formattedOrderRequest = await this[_formatOrderRequest]();
                const order = await this.stripeHelper.getStripeOrder(formattedOrderRequest);
                return resolve(order);
            }catch(error){
                return reject(error);
            }
            
        });
    }

    [_formatOrderRequest](){
        return new Promise(async (resolve, reject) => {
            try{
                let orderRequest = {
                    currency: 'usd',
                    items: await this.shoppingCart.getListOfItemsForStripeRequest(),
                    //shipping: await this.contactInfo.getShippingForStripeRequest(),
                    customer: this.stripeCustomer.id,
                    email: this.stripeCustomer.email,
                };
                debug(orderRequest);
                return resolve(orderRequest);
            }catch(error){
                debug('Error formatting request object', error);
                return reject(error);
            }
            
        })
    }

}