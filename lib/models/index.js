const User = require('./User');
const Customer = require('./Customer');
const Inventory = require('./Inventory');
const Message = require('./Message');

module.exports = function(db){
    module = {};

    module.User = User(db);
    module.Customer = Customer(db);
    module.Inventory = Inventory(db);
    module.Message = Message(db);

    return module;
}

