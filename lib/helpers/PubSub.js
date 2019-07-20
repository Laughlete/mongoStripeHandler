'use strict'

const EventEmitter = require('events');
const conf = require('config');
const debug = require('debug')('mongoStripeHelper:PubSub');
const Redis = require('ioredis');

const _orderExpired = Symbol('orderExpired');
const _testKey = Symbol('testKey');

const expiredSubKey = '__keyevent@0__:expired';

module.exports = class PubSub  extends EventEmitter{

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
                console.log('[expired]', channel, message);
                this[_testKey]();
                
            }.bind(this));
            
        })
    }

    [_testKey](){
        try{
            this.pub.set('testing','redis notify-keyspace-events : expired');
            this.pub.set('another', 'someValue', 'EX', 10);
        }catch(error){
            console.log(error);
        }
        
    }
}