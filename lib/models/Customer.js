var mongoose = require('mongoose');

module.exports = function(db) {
	const CustomerSchema = mongoose.Schema({  
		firstName: String,
		lastName: String,
		fullName: String,
		email: { type: String, unique: true },
		password: String,
        guid: { type: String, unique: true },
        facebook: Object,
		google: Object,
		loginMethod: String,
		lastLogin: String,
		newsletter: Boolean,
		ip: String,
		stripe: Object,
	},{ collection : 'customers' });
	db.model('Customer', CustomerSchema);
	return db.model('Customer');
};