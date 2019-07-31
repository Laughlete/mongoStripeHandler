const Joi = require('@hapi/joi');



    const contactInfoSchema = Joi.object().keys({
            address1: Joi.string().required(),//"7628 Spring Dr."
            address2: Joi.string().optional().allow(''),//""
            city: Joi.string().required(),//"Watauga"
            country: Joi.string().required(),//"US"
            email: Joi.string().email().required(),//"jimmyleehales@gmail.com"
            name: Joi.string().required(),//"James Hales"
            phone: Joi.string(),//"8013096706"
            state: Joi.string().required(),//"WY"
            zip: Joi.string().regex(/^\d{5}$/).required(),//"76148"
    });

    const itemsInCartSchema = Joi.array().items(Joi.object().keys({
        cartItemID: Joi.string().required(),
        cut: Joi.string().required(),
        itemID: Joi.string().required(),
        photoID: Joi.string().optional().allow(''),
        name: Joi.string().optional().allow(''),
        descriptionShort: Joi.string().optional().allow(''),
        price: Joi.number().optional().allow(''),
        quantity: Joi.number().min(1).max(20).integer().required(),
        size: Joi.string().regex(/^xSmall$|^small$|^medium$|^large$|^xLarge$|^xxLarge$/).required(),
        colorValue: Joi.string().regex(/^\#([a-zA-Z]|\d){3,6}$/).optional().allow(''),
        colorName: Joi.string().required(),
        promo: Joi.string().optional().allow(''),
        type: Joi.string().optional().allow(''),
    }));

    const createOrderSchema = Joi.object().keys({
        contactInfo: contactInfoSchema.required(),
        itemsInCart: itemsInCartSchema.required()
    });

    const updateShippingSchema = Joi.object().keys({
        orderID: Joi.string().required(),
        shippingMethod: Joi.string().required(),
    });

    const purchaseSchema = Joi.object().keys({
        token: Joi.string().required(),
        orderID: Joi.string().required(),
    });

    const getItemSchema = Joi.object().keys({
        id: Joi.string().required().allow(''),
        time: Joi.number().allow('')
    });

module.exports = {
    createOrderSchema: createOrderSchema,
    itemsInCartSchema: itemsInCartSchema,
    contactInfoSchema: contactInfoSchema,
    updateShippingSchema: updateShippingSchema,
    purchaseSchema: purchaseSchema,
    getItemSchema: getItemSchema,
};

