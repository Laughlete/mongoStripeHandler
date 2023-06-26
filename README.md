# mongoStripeHandler
Saves/reads data from Mongo DB and makes necessary updates to the Stipe model.

# Config
The application's root folder must contain a folder `config` with default.json and production.json files which the contain the following
object for their respective environments:
```
{
	"db": {
			"uri": [your mongo db connect string]
	},
	"aws": {
			"inventoryAccess": [yourAccessCode],
			"inventorySecret": [yourSecretCode],
			"region":"us-west-2",
			"inventoryImageBucketURL": [URL to where your images are saved]
	},
    	"stripe": {
				"token": [stripeToken],
				"secret": [stripeSecret]
	},
	"laughlete": {
		"itemURLPrefix": [URL to items prefix]
	}
}
```
