var mongoose = require('mongoose');

module.exports = function(db) {
	var colors = require('./Colors')(db);
	const InventorySchema = mongoose.Schema({  
		id: {type: String, unique: true},
		name: String,
		active: Boolean,
		descriptionShort: String,
		descriptionLong: String,
		detailsCare: Object,
		price: Number,
		categories: [String],
		colors: [colors],
		cut: String,
		packageDimensions: Array,
		dateCreated: Date,
		purchaseHistory: Array,
	},{ collection : 'inventory' });
	db.model('Inventory', InventorySchema);
	return db.model('Inventory');
};