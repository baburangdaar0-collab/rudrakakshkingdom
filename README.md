# Rudraksha Kingdom: store with database on Vercel

What you get
- index.html            the store (shop, bracelets, cart, checkout, login, admin dashboard)
- api/[...slug].js      the whole backend in ONE file (Vercel serverless function)
- Database              Upstash Redis (free plan is enough to start)

## 1. Deploy
1. Create a GitHub repository and upload everything in this folder. Make sure the `api` FOLDER is uploaded
   (on GitHub use Add file > Upload files and drag the whole `api` folder, or use Add file > Create new file,
   type `api/[...slug].js` as the name, and paste the code).
2. On vercel.com: Add New > Project > import the repository.
   Framework Preset: Other. Leave Build Command and Output Directory empty. Deploy.

## 2. Add the database
1. In your Vercel project open the Storage tab > Create / Connect Database > Upstash > Redis.
2. Create it (free plan) and connect it to this project. Vercel adds KV_REST_API_URL and
   KV_REST_API_TOKEN automatically.

## 3. Add the settings
Project > Settings > Environment Variables (see .env.example):
- ADMIN_ID         Soham@rudrakshkingdom
- ADMIN_PASSWORD   Soham@7890   (change it to something only you know)
- SESSION_SECRET   a long random string (for example: openssl rand -hex 32)
- GOOGLE_CLIENT_ID optional, for "Continue with Google"

Then redeploy: Deployments > latest > Redeploy.

## 4. Use it
- Open your site > Login > Admin login > sign in. You get Orders and Products.
- Add / edit / delete products and upload photos. They save to the database and show to every visitor at once.
- Customers can order as guests; every order appears in Admin > Orders with a status you can change
  (Confirmed also lowers stock). Orders also open a WhatsApp message to you.
- Customers can sign up with email and password (or Google) and write reviews. You can delete reviews.

## Google sign-in (optional)
1. Google Cloud Console > APIs and Services > Credentials > Create OAuth client ID > Web application.
2. Add your site address (https://yourdomain.com) under Authorized JavaScript origins.
3. Put the Client ID in GOOGLE_CLIENT_ID in Vercel and redeploy.

## Razorpay online payments (UPI, cards, netbanking)
1. Razorpay Dashboard > Settings > API Keys > Generate Key. Start with TEST mode keys (they begin with rzp_test_).
2. In Vercel > Settings > Environment Variables add:
   - RAZORPAY_KEY_ID      your Key Id
   - RAZORPAY_KEY_SECRET  your Key Secret
   Then redeploy. Checkout now shows "Pay online (UPI, cards, netbanking)" as the first payment option.
3. Optional but recommended (marks the order paid even if the customer closes the browser after paying):
   Razorpay Dashboard > Settings > Webhooks > Add new webhook
   - URL: https://YOUR-SITE/api/pay/webhook
   - Events: payment.captured and order.paid
   - Secret: type any text (this store does not use it; it checks every payment directly with Razorpay).
4. Test with Razorpay's test UPI id (success@razorpay) or test cards. When happy, switch to LIVE keys in Vercel and redeploy.
5. In Razorpay: Settings > Payment Capture > Automatic, so paid orders are captured without manual work.

How it works
- The server recalculates the total from your catalogue, creates the Razorpay order, and the customer pays in Razorpay's window.
- The server verifies Razorpay's signature before marking the order paid. Orders waiting for payment show as
  "Awaiting payment" in Admin > Orders and become "New" with a green "Paid" badge once payment is verified.
- Refunds are done from the Razorpay dashboard.

## Security notes
- Passwords are checked on the server. The admin password lives only in Vercel settings, not in the page.
- Admin and customer sessions use signed, HttpOnly cookies. Login attempts are rate limited.
- Prices are re-checked on the server, so customers cannot change an order's total.
- Photos are stored in the database (about 100-250 KB each) and served from /api/img.

## Local test (optional)
    node test/dev.js     # fake database, site on http://localhost:9700
