import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { MongoClient, ObjectId, ServerApiVersion } from "mongodb";
import Stripe from "stripe";
dotenv.config();
const stripe = new Stripe(process.env.PAYMENT_GATEWAY_KEY); const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// MongoDB URI
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.qvi03.mongodb.net/?appName=Cluster0`;

// Create a MongoClient
const client = new MongoClient(uri, {
    serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
    },
});

async function run() {
    try {
        await client.connect();

        const database = client.db("parcelDB");
        const parcelsCollection = database.collection("parcels");

        const paymentsCollection = database.collection("payments")

        app.get("/parcels", async (req, res) => {
            const parcels = await parcelsCollection.find({}).toArray();
            res.json(parcels);
        });

        app.post("/parcels", async (req, res) => {
            try {
                const newParcel = req.body;

                // Add creation timestamp
                newParcel.createdAt = new Date();

                const result = await parcelsCollection.insertOne(newParcel);

                res.status(201).json({
                    message: "Parcel created successfully",
                    parcelId: result.insertedId,
                });
            } catch (error) {
                console.error("Error creating parcel:", error);
                res.status(500).json({ message: "Server error" });
            }
        });
        app.get("/parcels", async (req, res) => {
            try {
                const email = req.query.email;
                console.log("Client requested parcels for email:", email);

                let query = {};
                if (email) {
                    query = { createdBy: email };
                }

                const parcels = await parcelsCollection
                    .find(query)
                    .sort({ createdAt: -1 })
                    .toArray();

                console.log("Parcels found:", parcels.length);
                res.status(200).json(parcels);
            } catch (error) {
                console.error("Error fetching parcels:", error);
                res.status(500).json({ message: "Server error while fetching parcels." });
            }
        });

        app.get("/parcels/:id", async (req, res) => {
            try {
                const id = req.params.id;
                const query = { _id: new ObjectId(id) };
                const parcel = await parcelsCollection.findOne(query);
                res.send(parcel);
            } catch (error) {
                console.error("Error fetching parcel by ID:", error);
                res.status(500).send({ message: "Server error" });
            }
        });


        app.delete("/parcels/:id", async (req, res) => {
            try {
                const { id } = req.params; // ✅ Correct
                const result = await parcelsCollection.deleteOne({ _id: new ObjectId(id) });
                res.send(result);
            } catch (error) {
                console.error("Error deleting parcel:", error);
                res.status(500).json({ message: "Server error while deleting parcel" });
            }
        });


        app.post("/payments", async (req, res) => {
            try {
                const { parcelId, email, transactionId, amount } = req.body;

                if (!parcelId || !email || !transactionId || !amount) {
                    return res.status(400).json({ message: "Missing required fields" });
                }

                // Update parcel payment status
                const updateParcel = await parcelsCollection.updateOne(
                    { _id: new ObjectId(parcelId) },
                    {
                        $set: {
                            status: "paid",
                            transactionId,
                            paymentDate: new Date(),
                        },
                    }
                );

                // Save payment history
                const paymentRecord = {
                    parcelId,
                    email,
                    amount,
                    transactionId,
                    payment_status: "paid",
                    paid_at_string: new Date().toISOString(),
                    paymentDate: new Date(),
                };

                const insertPayment = await paymentsCollection.insertOne(paymentRecord);

                res.status(200).json({
                    message: "Payment recorded successfully",
                    updateParcel,
                    insertPayment,
                });
            } catch (error) {
                console.error("Error updating payment:", error);
                res.status(500).json({ message: "Server error while updating payment" });
            }
        });


        app.get("/payments", async (req, res) => {
            try {
                const { email } = req.query;
                let query = {};

                if (email) {
                    // if email provided → show user’s payment history
                    query.email = email;
                }

                const payments = await paymentsCollection
                    .find(query)
                    .sort({ paid_at: -1 }) // latest first
                    .toArray();
                res.send(payments);
                if (!payments.length) {
                    return res.status(404).json({ message: "No payment history found" });
                }

                res.status(200).json(payments);
            } catch (error) {
                console.error("Error fetching payment history:", error);
                res.status(500).json({ message: "Server error while fetching payments" });
            }
        });



        app.post("/tracking", async (req, res) => {
            try {
                const { tracking_id, parcel_id, status, location, message, updated_by = '' } = req.body;



                const log = {
                    tracking_id,
                    parcel_id: parcel_id ? new ObjectId(parcel_id) : null,
                    status,
                    location,
                    message,
                    updated_by,
                    time: new Date(),
                    updated_by,
                }

                const result = await trackingCollection.insertOne(log);
                res.send(201).json({ message: "Tracking update added", id: result.insertedId });
            } catch (error) {
                console.error(error);
                res.status(500).json({ message: "Server error creating tracking update" });
            }
        });




        app.post('/create-payment-intent', async (req, res) => {
            const amounInCents = req.body.amounInCents

            try {
                const paymentAmount = await stripe.paymentIntents.create({
                    amount: amounInCents,
                    currency: 'usd',
                    payment_method_types: ['card']
                });
                res.json({ clientSecret: paymentAmount.client_secret });
            } catch (error) {
                console.error("Error creating payment intent:", error);
                res.status(500).json({ message: "Server error while creating payment intent" });
            }
        })

        await client.db("admin").command({ ping: 1 });
        console.log("Pinged your deployment. You successfully connected to MongoDB!");
    } catch (error) {
        console.error("MongoDB connection error:", error);
    }
    // do NOT close client here if you plan to use it in routes
    // await client.close();
}
run().catch(console.dir);

// Test route
app.get("/", (req, res) => {
    res.send("Parcel server is running!");
});

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});
