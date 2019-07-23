const Boom = require('@hapi/boom');

class ErrorHandler {

    handleError(stripeError){
        switch(stripeError.code){
            case 'out_of_inventory':
                return new Boom(`We\'re sorry, one or more of the item in your cart are out of stock. -- ${stripeError.message}`);
            default:
                return (stripeError.message) ? new Boom(stripeError.message) : Boom('Something went wrong');
        }
    }

}

module.exports = ErrorHandler;