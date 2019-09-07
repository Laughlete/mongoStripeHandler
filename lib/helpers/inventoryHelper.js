const AWS = require('aws-sdk');
const config = require('config');
const _ = require('lodash');
const debug = require('debug')('laughleteAdmin:inventoryHelper');
const SIZE_WEIGHTS = require('../Constants').SIZE_WEIGHTS;
const moment = require('moment');

AWS.config.update({
	region: 'us-west-2',
	accessKeyId: config.get('aws.inventoryAccess'),
	secretAccessKey: config.get('aws.inventorySecret'),
	maxRetries: 5
});
var s3 = new AWS.S3();

module.exports = function(inventory) {
    module = {};

    module.removeDeletedImagesFromS3 = async (itemID, colors) => {
        return new Promise((resolve, reject) => {
            var params = {
                Bucket: 'render-inventory-images', 
                MaxKeys: 500,
                Prefix: itemID
			};
			//fetch current images for item before update
            s3.listObjectsV2(params, async function(err, data) {
                if (err) debug(err, err.stack); // an error occurred
                if(data.KeyCount > 0) {
					let newImages = [];
                    _.forEach(colors, (color) => {
                        _.forEach(color.croppedImages, (image) => {
                            newImages.push(itemID + '-' + image.id + '.jpg');
                        });
                    });
                    const oldImages = data.Contents.map(content => content.Key);
                    let imagesToDelete = [];
                    _.forEach(oldImages, (oldImage) => {
                        if(newImages.indexOf(oldImage) < 0) {
                            imagesToDelete.push(oldImage);
                        }
                    });
                    if(imagesToDelete.length > 0) {
                        try{
                            await deleteImages(imagesToDelete);
                        }catch(error){
                            console.log('Failed to delete image');
                        }
                        
                    }
                    
				}
				return resolve();//all done!
            });
        });
		
    }
    
    function deleteImages(imagesToDelete) {
		return new Promise(async (resolve, reject) => {
			var params = {
				Bucket: 'render-inventory-images', 
				Delete: {
					Objects: imagesToDelete.map((image) => {
						return {
							Key: image
						};
					}), 
					Quiet: false
				}
			};
			s3.deleteObjects(params, function(err, data) {
				if (err) {
					debug(err, err.stack); // an error occurred
					reject({success: false, message: 'Couldn\'t delete images'});
				}
				debug(data);
				resolve({success: true});
			});
		});
    }
    
    module.deleteAllImages = (itemID) => {
		return new Promise((resolve, reject) => {
			var params = {
				Bucket: 'render-inventory-images', 
				MaxKeys: 500,
				Prefix: itemID
			};
			s3.listObjectsV2(params, async function(err, data) {
				if (err) {
					debug(err, err.stack);
					reject(err);
				}
				if(data.KeyCount > 0) {
					try{
						const allImages = data.Contents.map(content => content.Key);
						const result = await deleteImages(allImages);
						return resolve(result);
					}catch(error) {
						return reject(error);
					}
				} else {
					return resolve();
				}
				
			});
		});
	};

	module.updateInventoryItem = (stripeSKU, updatedFields) => {
		return new Promise(async (resolve, reject) => {
			debug(stripeSKU, updatedFields);
			try{
				let updatedProduct = await inventory.findOne({id: stripeSKU.product});
				debug('Original Product:', updatedProduct);

				//Update Product fields
				
				//This will update all sizes, so avoid for now
				updatedProduct.packageDimensions = await updateDimensions(updatedProduct.packageDimensions, stripeSKU.package_dimensions, stripeSKU.attributes.size);
				const updatedColor = stripeSKU.attributes.color;
				let indexOfColor;
				let colorItemToUpdate = updatedProduct.colors.filter((colorItem, index) => {
					if(colorItem.color.text.replace(/\s/g, "_").indexOf(updatedColor) >= 0){
						indexOfColor = index;
						return true;
					}
					return false;
				})
				colorItemToUpdate = colorItemToUpdate[0];
				debug(colorItemToUpdate);
				colorItemToUpdate.sizeAmounts[stripeSKU.attributes.size] = stripeSKU.inventory.quantity;
				colorItemToUpdate.active = stripeSKU.active;

				updatedProduct.colors[indexOfColor] = colorItemToUpdate;

				debug('updated product');

				const savedProduct = await inventory.findOneAndUpdate({id: updatedProduct.id}, updatedProduct, {upsert: true});

				return resolve({savedProduct: savedProduct, quantity: stripeSKU.inventory.quantity});
			}catch(error){
				debug('Error updated laughlete inventory item', error);
				return reject(error);
			}
		});
	}

	const updateDimensions = (oldDimensions, newDimensions, size) => {
		return new Promise((resolve, reject) => {
			try{
				let sizeRowIndex;
				switch(size) {
					case 'xSmall':
						sizeRowIndex = SIZE_WEIGHTS.X_SMALL_ROW
						break;
					case 'small':
						sizeRowIndex = SIZE_WEIGHTS.SMALL_ROW;
						break;
					case 'medium':
						sizeRowIndex = SIZE_WEIGHTS.MEDIUM_ROW;
						break;
					case 'large':
						sizeRowIndex = SIZE_WEIGHTS.LARGE_ROW;
						break;
					case 'xLarge':
						sizeRowIndex = SIZE_WEIGHTS.X_LARGE_ROW;
						break;
					case 'xxLarge':
						sizeRowIndex = SIZE_WEIGHTS.XX_LARGE_ROW;
						break;
					default:
						return reject('Size is invalid', size);
				}
	
				const updatedRow = new Array();
				updatedRow[SIZE_WEIGHTS.WIDTH_COL] = newDimensions.width;
				updatedRow[SIZE_WEIGHTS.HEIGHT_COL] = newDimensions.height;
				updatedRow[SIZE_WEIGHTS.LENGTH_COL] = newDimensions.length;
				updatedRow[SIZE_WEIGHTS.WEIGHT_COL] = newDimensions.weight;
	
				const updatedDimensions = [
					...oldDimensions.slice(0, sizeRowIndex),
					updatedRow,
					...oldDimensions.slice(sizeRowIndex + 1, oldDimensions.length)
				]
	
				return resolve(updatedDimensions)
			}catch(error){
				debug('Error updating dimensions');
				return reject(error);
			}
		});
		
	}

	module.updateProductViaWebhook = (stripeProduct, oldValues) => {
		return new Promise((resolve, reject) => {
			try{
				debug('stripeProduct', stripeProduct);
				debug('oldValues', oldValues);
				return resolve();
			}catch(error){
				debug('Error updating Laughlete product', error);
				return reject(error);
			}
		});
	}

	module.sortProducts = (productArray) => {
		return new Promise((resolve, reject) => {
			try{
				const sorted = productArray.sort((a, b) => {
					// const aSaleAmount = (a.purchaseHistory) ? a.purchaseHistory.length : 0;
					// const bSaleAmount = (b.purchaseHistory) ? b.purchaseHistory.length : 0;

					// if(aSaleAmount > 0 || bSaleAmount > 0 && aSaleAmount !== bSaleAmount){
					// 	const value = bSaleAmount - aSaleAmount;
					// 	//debug('difference', value);
					// 	return value;
					// }

					if(a.name.toLowerCase() > b.name.toLowerCase()){
						return 1;
					}else if(a.name.toLowerCase() < b.name.toLowerCase()){
						return -1;
					} else{
						return 0;
					}
				});
				// for(let i in sorted){
				// 	if(sorted[i].purchaseHistory){
				// 		console.log(sorted[i].purchaseHistory.length);
				// 	}else{
				// 		console.log('0');
				// 	}
				// }
				return resolve(sorted);
			}catch(error){
				debug('Error sorting products', error);
				return reject(error);
			}
		});
	}

	const regexSKU = /sku_(.{9})-.*/;
	module.updateSellCounts = (itemsSoldArray) => {
		return new Promise(async (resolve, reject) => {
			try{
				
				const skuItems = itemsSoldArray.filter((item) => {
					return item.type === 'sku';
				})
				
				const promises = skuItems.map((item) => {
					return new Promise(async (resolve, reject) => {
						const match = regexSKU.exec(item.parent);
						debug(match);
						const parentID = match[1];
						
						const date = moment().format('YYYY-MM-DD HH:mm');
						let allItems = [];
						for(let i = 0; i < item.quantity; i++){
							allItems.push(date);
						}
						const inventoryItem = await inventory.findOneAndUpdate({id: parentID}, {$push: {'purchaseHistory': allItems}});
						

						return resolve();
					});
				})

				await Promise.all(promises);

				return resolve();
			}catch(error){
				debug('Error updating sell counts', error);
				return reject(error);
			}
		});
	}

    return module;

}