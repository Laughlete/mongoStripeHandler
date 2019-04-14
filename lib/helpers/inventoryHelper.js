const AWS = require('aws-sdk');
const config = require('config');
const _ = require('lodash');
const debug = require('debug')('laughleteAdmin:inventoryHelper');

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

    return module;

}