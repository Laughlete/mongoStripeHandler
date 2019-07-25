'use strict'

const EventEmitter = require('events');
const config = require('config');
const debug = require('debug')('laughlete:mongoStripeHelper:OrderPubSub');
const Redis = require('ioredis');

const _orderExpired = Symbol('orderExpired');
const _testKey = Symbol('testKey');

const expiredSubKey = '__keyevent@0__:expired';

const orderRegexPatter = new RegExp(/^or_\w+/);

/**
 * In charge of deleting pending orders in Stripe after 15 minutes if user hasn't completed the charge.
 */
module.exports = class OrderPubSub  extends EventEmitter{

    constructor(){
        super();
        this.redisHost = (process.env.BYPASS_REDIS === 'true') ? 'localhost' : config.get('redis.host');
        
        this.pub = null;
        this.expiredEvents = null;

    }

    init(){
        try{   
            this.pub = new Redis({host: this.redisHost});
            this.pub.on('ready', () => {
                this.sub = new Redis({host: this.redisHost});
                this.pub.config('SET', 'notify-keyspace-events', 'Ex');

                this.sub.on('ready', () => {
                    this.emit('ready');
                    this[_orderExpired]();
                    this[_testKey]();
                });
            });

            

            

            this.pub.on('error', (error) => {
                debug(error);
                this.emit('RedisHelper failed to initialize');
            });
            
            
        }catch(error){
            debug(error);
            this.emit('RedisHelper failed to initialize');
        }
        
    }

    [_orderExpired](e, r){
        
        this.sub.subscribe(expiredSubKey, () => {
            
            this.sub.on('message', async function (channel, message){
                debug('[expired]', channel, message);
                const result = orderRegexPatter.exec(message);
                if(!result) {
                    debug('expired key is not an order. No nothing.', message);
                    return;
                }
                return this.emit('orderCanceled', message);
                
            }.bind(this));
            
        })
    }


    /**
     * FOR TESTING
     */
    [_testKey](){
        try{
            this.pub.set('testing','redis notify-keyspace-events : expired');
            this.pub.set('another', 'someValue', 'EX', 10);
        }catch(error){
            console.log(error);
        }
        
    }

    cacheOrder(key, value, ex = 900) {
        return new Promise((resolve, reject) => {
            try{
                this.pub.set(key, value, 'EX', ex);
                resolve();
            }catch(error){ 
                reject(error);
            }
        });
    }

    /**
     * Called to verify that order lives in cache
     * @param {String} orderID 
     */
    verifyOrder(orderID){
        return new Promise(async (resolve, reject) => {
            try{
                const order = await  this.pub.get(orderID);
                if(order == null) return reject('Order doesn\'t exist');
                await this.pub.del(orderID);
                return resolve(order);
            }catch(error){
                debug('failed to get order from cache', error);
                return reject(error);
            }
            
        })
    }
}