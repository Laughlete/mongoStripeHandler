'use strict';

const assert = require('assert');
const debug = require('debug')('laughlete:mongoStripeHandler:test');

const MongoStripeHandler = require('../lib/mongoStripeHandler');

let mongoStripeHandler;

const testItem01 = {
    "categories" : [ 
        "Sports", 
        "Running"
    ],
    "id" : "f2bN-Ft92",
    "name" : "TestItem",
    "active" : true,
    "descriptionShort" : "Short description",
    "descriptionLong" : "Product description",
    "price" : 6063,
    "colors" : [ 
        {
            "color" : {
                "key" : "#A2A2D0",
                "value" : "#A2A2D0",
                "text" : "Blue Bell"
            },
            "sizeAmounts" : {
                "xSmall" : "5",
                "small" : "4",
                "medium" : "3",
                "large" : "3",
                "xLarge" : "3"
            },
            "croppedImages" : [ 
                {
                    "id" : "bUjqZ1_uI",
                    "itemID" : "f2bN-Ft92"
                }
            ]
        }, 
        {
            "color" : {
                "key" : "#BC5D58",
                "value" : "#BC5D58",
                "text" : "Chestnut"
            },
            "sizeAmounts" : {
                "xSmall" : "3",
                "small" : "4",
                "medium" : "5",
                "large" : "100",
                "xLarge" : "5"
            },
            "croppedImages" : [ 
                {
                    "id" : "yZ0VNejpo",
                    "itemID" : "f2bN-Ft92"
                }
            ]
        }
    ],
    "cut" : "mensTankTop",
    "detailsCare" : {
        "0" : "Love it dearly"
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
                return mongoStripeHandler.saveUpdateProduct(testItem01);
            }catch(error){
                debug('error saving item', error);
                assert(false);
            }
            
        });

        it('Should delete the above object that was just saved', async function() {
            try{
                return mongoStripeHandler.deleteDeactivateProduct(testItem01.id)
            }catch(error){
                debug('error deleting item', error);
                assert(false);
            }
        });

        it('Should save an item to the DB again and create it in Stripe', async function() {
            try{
                return mongoStripeHandler.saveUpdateProduct(testItem01);
            }catch(error){
                debug('error saving item', error);
                assert(false);
            }
            
        });

        it('Should make a purchase', async function() {
            
        });

    });

});