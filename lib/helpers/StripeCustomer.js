const debug = require('debug')('laughlete:mongoStripeHandler:StripeCustomer');
const Schemas = require('../Schemas');
const Joi = require('@hapi/joi');

module.exports = class StripeCustomer{
    constructor(contactInfoData){
        if(contactInfoData){
            debug('creating StripeCustomer', contactInfoData);
        }
        const result = Joi.validate(contactInfoData, Schemas.contactInfoSchema)
        if(result.error){
            debug('Failed to create StripeCustomer', result.error);
            return undefined;
        }
        for( let o in contactInfoData) this[o] = contactInfoData[o];
    }


    getEmail(){
        return this.email;
    }

    getShippingForStripeRequest(){
        return new Promise((resolve, reject) => {
            try{
                let shippingRequest =  {
                    name: this.name,
                    address: {
                        line1: this.address1,
                        city: this.city,
                        country: 'US',
                        postal_code: this.zip,
                        state: this.state
                    }
                }
                if(this.address2) shippingRequest.address.line2 = this.address2;
                if(this.phone) shippingRequest.phone = this.phone;
                return resolve(shippingRequest);
            }catch(error){
                debug('Error creating shipping info for Stripe request', error);
                return reject(error);
            }
        });
    }
}