var mongoose = require('mongoose');

module.exports = function() {
	const ColorSchema = mongoose.Schema({  
		color: Object,
		croppedImages: Object,
		sizeAmounts: Object,
		active: Boolean,
	});
	return ColorSchema;
};