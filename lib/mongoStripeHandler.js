'use strict'

const Joi = require('joi');
const AWS = require('aws-sdk');
const config = require('config');
const debug = require('debug')('articleOverseer');
const moment = require('moment');
const EventEmitter = require('events');
const mongoose = require('mongoose');



//saving schema
const schema = Joi.object().keys({
    id: Joi.string().required(),
    name: Joi.string().required(),
    categories: Joi.array().required(),
    price: Joi.number().required(),
    colors: Joi.array().required(),
    cut: Joi.string().required(),
    descriptionShort: Joi.string().max(100).allow('').allow(null),
    descriptionLong: Joi.string().max(800).allow('').allow(null),
    detailsCare: Joi.object()
});

/** Models */

/********* */

class MongoStripeHandler extends EventEmitter {

    init() {
        this.dbConnectString = (config.get('db.uri')) ? config.get('db.uri') : '';

        this.stripeToken = (config.get('stripe.token')) ? config.get('stripe.token') : '';
        this.stripeSecret = (config.get('stripe.secret')) ? config.get('stripe.secret') : '';

        this.s3Access = (config.get('aws.inventoryAccess')) ? config.get('aws.inventoryAccess') : '';
        this.s3Secret = (config.get('aws.inventorySecret')) ? config.get('aws.inventorySecret') : '';
        this.region = (config.get('aws.region')) ? config.get('aws.region') : '';
        this.inventoryImageBucketURL = (config.get('aws.inventoryImageBucketURL')) ? config.get('aws.inventoryImageBucketURL') : '';

       

        const db = mongoose.connection;
        
        db.on('error', function(err) {
            console.error.bind(console, 'connection error:');
            this.emit('error', err);
        }.bind(this));
        db.once('open', function() {
            this.inventory = require('./models/Inventory')(db);
            this.inventoryHelper = require('./helpers/inventoryHelper')(this.inventory);

            if(this.dbConnectString && this.stripeToken && this.stripeSecret &&
                this.s3Access && this.s3Secret && this.region && this.inventoryImageBucketURL){
                    this.emit('ready');
            }else {
                this.emit('error', '');
            }
        }.bind(this));

        mongoose.connect(this.dbConnectString, {});
        
    }

    saveItem(itemToSave) {
        return new Promise((resolve, reject) => {
    
            const result = Joi.validate(itemToSave, schema);
            if(result.error) {
                return next(Boom.badRequest(result.error.message));
            }
            const newItem = result.value;
    
            this.inventory.findOne({id: newItem.id}, async (err, item) => {
                if(err) {return reject(err);}
                
                if(item) { //Update item here
                    const toUpdateItem = {
                        name: newItem.name,
                        descriptionShort: newItem.descriptionShort,
                        descriptionLong: newItem.descriptionLong,
                        price: newItem.price,
                        categories: newItem.categories,
                        colors: newItem.colors,
                        cut: newItem.cut,
                        detailsCare: newItem.detailsCare
                    };
                    await this.inventoryHelper.removeDeletedImagesFromS3(newItem.id, newItem.colors);
                    this.inventory.findOneAndUpdate({id: newItem.id}, toUpdateItem, {upsert: true}, function (err, updatedItem) {
                        if(err) {return reject(err);}
                        return resolve(updatedItem);
                    });
                } else {//create new item
                    const newInventory = new this.inventory({
                        id: newItem.id,
                        name: newItem.name,
                        descriptionShort: newItem.descriptionShort,
                        descriptionLong: newItem.descriptionLong,
                        price: newItem.price,
                        categories: newItem.categories,
                        colors: newItem.colors,
                        cut: newItem.cut,
                        detailsCare: newItem.detailsCare
                    });
                    newInventory.save(function(err, newItem){
                        if(err) {
                            return reject(err);
                        }
                        return resolve(newItem);
                    });
                }
            });
        });
    };
}

module.exports = MongoStripeHandler;