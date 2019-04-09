var mongoose = require('mongoose');

module.exports = function(db) {
	
	const UserSchema = mongoose.Schema({  
		firstName: String,
		lastName: String,
		email: { type: String, unique: true },
		password: String,
		guid: String,
		roles: [String]
	},{ collection : 'users' });
	db.model('User', UserSchema);
	return db.model('User');
};