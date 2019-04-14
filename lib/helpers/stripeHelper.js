const boom = require('boom');
const debug = require('debug')('mongoStripeHelper:stripeHelper');

class StripeHelper {

    constructor(params){
        this.stripeToken = params.stripeToken;
        this.stripeSecret = params.stripeSecret;
        this.inventoryImageBucketURL = params.inventoryImageBucketURL;

        this.stripe = require('stripe')(this.stripeSecret);
    }

    saveItem(newItem){
        return new Promise(async (resolve, reject) => {
            //Laughlete Products that contain multiple colors are saved as seperate products in Stripe

            try{
                const stripeProducts = await this.laughleteToStripeProductGenerator(newItem);
                debug(stripeProducts);
            }catch(error){
                return reject(error);
            }
             

        })
        
    }

    updateItem(item){
        return new Promise(async (resolve, reject) => {
            if(!item.id) return reject(new boom('item is missing id'));
            try{
                const oldItem = await this.stripe.products.retrieve(item.id);
                
            }catch(error){
                if(error.statusCode === 404){//item doesn't exist, save as new
                    try{
                        await this.saveItem(item);
                    }catch(error2){
                        if(error2){
                            return reject(error2);
                        }
                    }
                }
                return resolve(new boom(error));
            }
            
        });
    }

    //Create Stripe object from Laughlete objects as per https://stripe.com/docs/api/products/create
    laughleteToStripeProductGenerator(laughleteItem){
        return new Promise((resolve, reject) => {
            if(!laughleteItem.colors) return reject(new boom('Item can\'t be saved to Stripe: missing colors'));

            let stripeObject = [];
            debug(laughleteItem);
            const itemCategories = (laughleteItem.categories) ? laughleteItem.categories.join('|') : '';
            laughleteItem.colors.forEach(color => {

                const STRIPE_IMAGE_LIMIT = 8;
                let imageURLs = [];//store item's specific color's images here
                for(let i = 0; i < color.croppedImages.length && i < STRIPE_IMAGE_LIMIT; i++){
                    const imageID = color.croppedImages[i].id;
                    imageURLs.push(`${this.inventoryImageBucketURL}${laughleteItem.id}-${imageID}.jpg`)
                }

                console.log(color);
                const newStripeProduct = {
                    id: `${laughleteItem.id}-${color.color.text}`,
                    name: `${name}-${color.color.text}`,
                    type: 'good',
                    active: laughleteItem.active,
                    metadata: {
                        cut: laughleteItem.cut,
                        categories: itemCategories

                    },
                    shippable: true,
                    images: imageURLs,
                    url: `https://laughlete.com/products/item/${laughleteItem.id}`
                }
            });
        });
    }
}

module.exports = StripeHelper;