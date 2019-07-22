const Schemas = require('../Schemas');
const Joi = require('@hapi/joi');

module.exports = class ShoppingCart{
    constructor(itemsInCart){
        const result = Joi.validate(itemsInCart, Schemas.itemsInCartSchema);
        if(result.error){
            debug(result.error);
            return undefined;
        }
        this.itemsInCart = itemsInCart;
    }

    // cartItemID: Joi.string().required(),
    // cut: Joi.string().required(),
    // itemID: Joi.string().required(),
    // photoID: Joi.string().optional().allow(''),
    // name: Joi.string().optional().allow(''),
    // descriptionShort: Joi.string().optional().allow(''),
    // price: Joi.number().optional().allow(''),
    // quantity: Joi.number().min(1).max(20).integer().required(),
    // size: Joi.string().regex(/^xSmall$|^small$|^medium$|^large$|^xLarge$/).required(),
    // colorValue: Joi.string().regex(/^\#([a-zA-Z]|\d){3,6}$/).optional().allow(''),
    // colorName: Joi.string().required(),
    // promo: Joi.string().optional().allow(''),
    // type: Joi.string().optional().allow(''),

    getListOfItemsForStripeRequest(){
        return new Promise((resolve, reject) => {
            try{
                const stripifiedItems = this.itemsInCart.map((item) => {
                    return {
                        type: 'sku',
                        parent: `sku_${item.itemID}-${item.colorName.replace(/\s/g, "_")}-${item.size}`,
                        quantity: item.quantity
                    }
                });
                return resolve(stripifiedItems);
            }catch(error){
                debug('Failed to stripify items', error);
                return reject(error);
            }
        });
    }
}