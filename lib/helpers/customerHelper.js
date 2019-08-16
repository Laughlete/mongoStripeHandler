const moment = require('moment');
const debug = require('debug')('laughlete:mongoStripeHandler:customerHelper');
const uuid = require('uuid');

module.exports = function(Customer) {
    module = {};

    module.signUpforNewsletter = (email, ip) => {
        return new Promise(async (resolve, reject) => {
            try{
                const customer = await Customer.findOne({email: email}, 'guid firstName lastName email newsletter');
                if(!customer){
                    const newCustomer = await module.createCustomer({email: email, newsletter: true, ip: ip});
                    return resolve();
                }else{
                    const updatedCustomer = await Customer.findOneAndUpdate({email: email}, {
                        newsletter: true,
                        ip: ip,
                    }, {upsert: true});
                    debug(`User ${email} signed up for newsletter`);
                    return resolve();
                }
            }catch(error){
                debug('Unable to update newsletter status for user', errro);
                return reject(error);
            }
        });
        
    }

    module.getCustomer = (email) => {
        return new Promise(async (resolve, reject) => {
            try{
                const customer = await Customer.findOne({email: email}, 'guid firstName lastName email newsletter stripe');
                return resolve(customer);
            }catch(error){
                debug('Failed getting user from db', error);
                return reject(error);
            }
            
        });
    }

    module.createCustomer = (fields) => {
        return new Promise((resolve, reject) => {
            try{
                const newCustomer = Customer({
                    firstName: fields.firstName,
                    lastName: fields.lastName,
                    fullName: fields.fullName,
                    email: fields.email.toLowerCase(),
                    guid: uuid.v4(),
                    password: fields.encrypedPassword,
                    loginMethod: 'local',
                    lastLogin: moment().format('YYYY-MM-DD HH:mm'),
                    stripe: fields.stripe,
                });
                newCustomer.save(function(err, newCustomer){
                    if(err) {
                        if(err.code === 11000) {
                            return reject(new boom.conflict('User already exists'));
                        }
                        return reject(new boom.serverUnavailable('Unable to save new Google user'));
                    }
                    return resolve((({ firstName, lastName, email, guid, loginMethod }) => ({ firstName, lastName, email, guid, loginMethod }))(newCustomer));
                });
            }catch(error){
                debug('Unable to create new user', error);
                return reject();
            }
            
        });
    }

    module.updateCustomer = (email, fields) => {
        return new Promise(async (resolve, reject) => {
            try{
                const updatedCustomer = await Customer.findOneAndUpdate({email: email}, fields, {new: true}).lean();
                return resolve(updatedCustomer);
            }catch(error){
                debug('Unable to update customer', error);
                return reject(error);
            }
        });
    }

    return module;
}