const User = require('./User');
const Customer = require('./Customer');
const Inventory = require('./Inventory');

module.exports = function(db){
    module = {};

    module.User = User(db);
    module.Customer = Customer(db);
    module.Inventory = Inventory(db);

    return module;
}

