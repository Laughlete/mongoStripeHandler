'use strict';

const assert = require('assert');
const debug = require('debug')('mongoStripeHandler:test');

const MongoStripeHandler = require('../lib/mongoStripeHandler');

let mongoStripeHandler;

const testItem01 = {
    "categories" : [ 
        "Fun"
    ],
    "id" : "testID01",
    "name" : "Test Shirt",
    "descriptionShort" : "",
    "descriptionLong" : "",
    "price" : 1100,
    "colors" : [ 
        {
            "color" : {
                "key" : "#2B6CC4",
                "value" : "#2B6CC4",
                "text" : "Denim"
            },
            "sizeAmounts" : {
                "xSmall" : "3",
                "small" : "4",
                "medium" : "5",
                "large" : "6",
                "xLarge" : "7"
            },
            "croppedImages" : [ 
                {
                    "id" : "0FJMqPaaG",
                    "itemID" : "6UPiuv2xj"
                }
            ]
        }
    ],
    "cut" : "mensTankTop",
};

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