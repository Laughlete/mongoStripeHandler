var mongoose = require('mongoose');

module.exports = function(db) {
    var colors = require('./Colors')(db);
    const inventory = require('./Inventory')(db);
	const PurchaseSchema = mongoose.Schema({
        userID: String,
        items: [inventory.schema],
        discounts: Number,
        shippingCost: Number,
        tax: Number,
        dateTime: Date,
        status: String
	},{ collection : 'purchases' });
	db.model('Purchase', PurchaseSchema);
	return db.model('Purchase');
};