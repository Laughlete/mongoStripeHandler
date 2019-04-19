'use strict';

const assert = require('assert');
const debug = require('debug')('mongoStripeHandler:test');

const MongoStripeHandler = require('../lib/mongoStripeHandler');

let mongoStripeHandler;

const testItem01 = {
    "categories" : [ 
        "Sports", 
        "Running"
    ],
    "id" : "lnSOvapAN",
    "name" : "test",
    "active" : true,
    "descriptionShort" : "A  Short Description",
    "descriptionLong" : "Produc descrtionsadfsdf",
    "price" : 4400,
    "colors" : [ 
        {
            "color" : {
                "key" : "#1F75FE",
                "value" : "#1F75FE",
                "text" : "Blue"
            },
            "sizeAmounts" : {
                "xSmall" : "5",
                "small" : "6",
                "medium" : "56",
                "large" : "6",
                "xLarge" : "4"
            },
            "croppedImages" : [ 
                {
                    "id" : "jlQHrfCLg",
                    "itemID" : "lnSOvapAN"
                }, 
                {
                    "id" : "1e6PXBXIn",
                    "itemID" : "lnSOvapAN"
                }
            ]
        }, 
        {
            "color" : {
                "key" : "#1CD3A2",
                "value" : "#1CD3A2",
                "text" : "Caribbean Green"
            },
            "sizeAmounts" : {
                "xSmall" : "4",
                "small" : "5",
                "medium" : "4",
                "large" : "5",
                "xLarge" : "4"
            },
            "croppedImages" : [ 
                {
                    "id" : "OI5nF36FJ",
                    "itemID" : "lnSOvapAN"
                }
            ]
        }
    ],
    "cut" : "mensTankTop",
    "detailsCare" : {
        "0" : "sdf"
    },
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
                return mongoStripeHandler.saveItemToDBAndStripe(testItem01);
            }catch(error){
                debug('error saving item', error);
                assert(false);
            }
            
        });

    });

});