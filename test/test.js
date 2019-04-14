'use strict';

const assert = require('assert');
const debug = require('debug')('mongoStripeHandler:test');

const MongoStripeHandler = require('../lib/mongoStripeHandler');

let mongoStripeHandler;

const testItem01 = {
    "categories" : [ 
        "Sports"
    ],
    "id" : "k3WMVo9Rm",
    "name" : "test01",
    "active": true,
    "descriptionShort" : "Short description here face",
    "descriptionLong" : "Product description here",
    "price" : 400,
    "colors" : [ 
        {
            "color" : {
                "key" : "#EFDECD",
                "value" : "#EFDECD",
                "text" : "Almond"
            },
            "sizeAmounts" : {
                "xSmall" : "4",
                "small" : "5",
                "medium" : "3",
                "large" : "5",
                "xLarge" : "4"
            },
            "croppedImages" : [ 
                {
                    "id" : "G7AuHBLTB",
                    "itemID" : "k3WMVo9Rm"
                }, 
                {
                    "id" : "3MZFvOhG2",
                    "itemID" : "k3WMVo9Rm"
                }
            ]
        }, 
        {
            "color" : {
                "key" : "#ACE5EE",
                "value" : "#ACE5EE",
                "text" : "Blizzard Blue"
            },
            "sizeAmounts" : {
                "xSmall" : "45",
                "small" : "45",
                "medium" : "345",
                "large" : "34",
                "xLarge" : "34"
            },
            "croppedImages" : [ 
                {
                    "id" : "jtWxRT1GS",
                    "itemID" : "k3WMVo9Rm"
                }, 
                {
                    "id" : "WLBbs2Wcn",
                    "itemID" : "k3WMVo9Rm"
                }
            ]
        }, 
        {
            "color" : {
                "key" : "#FFAACC",
                "value" : "#FFAACC",
                "text" : "Carnation Pink"
            },
            "sizeAmounts" : {
                "xSmall" : "44",
                "small" : "33",
                "medium" : "34",
                "large" : "43",
                "xLarge" : "332"
            },
            "croppedImages" : [ 
                {
                    "id" : "izJGH4PvS",
                    "itemID" : "k3WMVo9Rm"
                }, 
                {
                    "id" : "OsQxtAqei",
                    "itemID" : "k3WMVo9Rm"
                }
            ]
        }
    ],
    "cut" : "mensTankTop",
}

describe('MongoStripeHandler', function() {
    describe('#constructor', function() {
        before(function(){
            return new Promise((resolve, reject)=> {
                mongoStripeHandler = new MongoStripeHandler();

                mongoStripeHandler.on('ready', () => {
                    return resolve();
                });

                mongoStripeHandler.on('error', (error) => {
                    debug('Error initializing mongoStripeHandler' ,error)
                    return reject();
                });

                mongoStripeHandler.init();
            })
        });

        it('Should save an item to the DB and create it in Stripe', async function() {
            try{
                await mongoStripeHandler.saveItem(testItem01);
            }catch(error){
                debug('error saving item', error);
                assert(false);
            }
            
        });

    });

});