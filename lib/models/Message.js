var mongoose = require('mongoose');

module.exports = function(db) {
	const MessageSchema = mongoose.Schema({  
		name: String,
		email: String,
		subject: String,
        message: String,
        ip: String,
        resolved: Boolean,
        date: String,
    });
    db.model('Message', MessageSchema);
	return db.model('Message');
};