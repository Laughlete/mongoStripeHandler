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
    "id" : "k3WMVo9Rm",
    "name" : "test01ONE",
    "descriptionShort" : "Short description here face",
    "descriptionLong" : "Product description here",
    "price" : 400,
    "colors" : [ 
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
                "key" : "#FF7538",
                "value" : "#FF7538",
                "text" : "Orange"
            },
            "sizeAmounts" : {
                "xSmall" : "5",
                "small" : "5",
                "medium" : "5",
                "large" : "5",
                "xLarge" : "5"
            },
            "croppedImages" : [ 
                {
                    "id" : "PVI34PIgZ",
                    "itemID" : "k3WMVo9Rm"
                }
            ]
        }
    ],
    "cut" : "mensTankTop",
    "detailsCare" : {},
    "active" : true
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