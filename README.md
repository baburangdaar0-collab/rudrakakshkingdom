# Rudraksha Kingdom: store with database on Vercel

What you get
- index.html            the store (shop, bracelets, cart, checkout, login, admin dashboard)
- img/ and media/       photos and the reel video (loaded on demand, cached)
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
   Then redeploy. Checkout now offers online payment only (UPI, cards, netbanking, wallets); cash on delivery and manual transfers are switched off, on the page and on the server.
3. Optional but recommended (marks the order paid even if the customer closes the browser after paying):
   Razorpay Dashboard > Settings > Webhooks > Add new webhook
   - URL: https://YOUR-SITE/api/pay-webhook
   - Events: payment.captured and order.paid
   - Secret: type any text (this store does not use it; it checks every payment directly with Razorpay).
4. Test with Razorpay's test UPI id (success@razorpay) or test cards. When happy, switch to LIVE keys in Vercel and redeploy.
5. In Razorpay: Settings > Payment Capture > Automatic, so paid orders are captured without manual work.

How it works
- The server recalculates the total from your catalogue, creates the Razorpay order, and the customer pays in Razorpay's window.
- The server verifies Razorpay's signature before marking the order paid. If the browser callback is missed (for example the
  customer closed the window after paying by QR), the server asks Razorpay directly and marks the order paid; Admin > Orders also
  re-checks unpaid orders automatically and has a "Check payment" button. Orders waiting for payment show as
  "Awaiting payment" in Admin > Orders and become "New" with a green "Paid" badge once payment is verified.
- Refunds are done from the Razorpay dashboard.

## Production domain: https://www.rudrakshkingdom.in
Razorpay LIVE keys only work from the website registered with Razorpay, so the store always runs from www.rudrakshkingdom.in:
- index.html declares https://www.rudrakshkingdom.in/ as its canonical address.
- Anyone who opens a *.vercel.app deployment address is redirected to the production domain (same page, same path).
  To test a deployment on its own address with TEST keys, add ?preview=1 to the address.
- The server refuses to start a payment with a live Razorpay key (rzp_live_...) unless the request really comes from
  www.rudrakshkingdom.in. This protects you even if someone finds a deployment address.
- vercel.json redirects rudrakshkingdom.in (without www) to www.rudrakshkingdom.in.
- No DNS or domain settings are touched by this code. In Vercel > Settings > Domains make sure www.rudrakshkingdom.in is
  added to this project and assigned to Production. Keep your existing domains as they are.
- Razorpay Dashboard > Account & Settings > Website and app settings: the website should be https://www.rudrakshkingdom.in.
  Webhook URL: https://www.rudrakshkingdom.in/api/pay-webhook
- Optional environment variable SITE_URL (default https://www.rudrakshkingdom.in) if the production address ever changes.

## Before going live: checklist
1. Set TEST keys (rzp_test_...) and open a deployment with ?preview=1. Pay with success@razorpay and confirm Admin > Orders shows "Paid".
2. Switch RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET to the LIVE keys (Production environment) and redeploy.
3. Open https://www.rudrakshkingdom.in, place a small real order, confirm it shows "Paid" in Admin > Orders, then refund it from Razorpay if you like.

## If a payment is taken but the order does not turn "Paid"
1. Open https://www.rudrakshkingdom.in/api/config and check it shows "v":"pay-3". If "v" is missing, the old backend file is still deployed:
   replace api/[...slug].js on GitHub with the latest slug.js and wait for Vercel to finish.
2. Log in as admin in the same browser, then open https://www.rudrakshkingdom.in/api/pay-diag. It lists the key mode (test or live),
   whether Razorpay accepted your keys (apiAuth), and, for your latest online orders, the payments Razorpay shows for them.
   (It never shows your secret.)
3. In Admin > Orders click "Check payment" on the order. Paid orders are also picked up automatically within about a minute.

## Uploading the photos (img folder) to GitHub: step by step
The page itself works without the photos, but product and section pictures need the img folder. Files must end up at img/NAME.webp in your repository.
1. In your GitHub repository click Add file > Create new file. In the name box type  img/placeholder.txt  (typing the / makes the folder). Type any text in the file and Commit.
2. Click the new img folder to open it. Now click Add file > Upload files (you are uploading INTO img).
3. On your computer open the unzipped rudraksha-store/img folder, press Ctrl+A to select all files inside it and drag them onto the GitHub page.
   GitHub accepts about 100 files at a time: drag the first 55 files, Commit, then repeat for the rest.
4. Do the same for the media folder (one file, reel.mp4) using  media/placeholder.txt  first.
5. Check: open https://www.rudrakshkingdom.in/img/56f331793816.webp - you should see the logo picture.
If you accidentally uploaded the files straight into the repository's top level (not inside img), the site still finds them: vercel.json forwards
/img/NAME.webp to /NAME.webp. If a photo is missing the page hides it instead of showing a broken icon, and Admin shows how many failed.

## Speed: how this version is built
- Photos live in the img/ folder and the reel video in media/. They load only when needed and the browser keeps them for a year
  (see vercel.json), so the first page is about 0.2 MB of HTML instead of 10 MB.
- The opening door animation is removed; the hero shows immediately. Heavy particle animations are off on phones and weaker devices.
- Upload the whole folder, including img/ and media/. GitHub's web page accepts up to 100 files per upload, so upload the img
  folder in two parts if it complains (all files go inside a folder named img). With the Vercel CLI (vercel --prod) everything uploads at once.
- Photos you add later from the admin panel are stored in the database and served from /api/img with long-term caching.

## Security notes
- Passwords are checked on the server. The admin password lives only in Vercel settings, not in the page.
- Admin and customer sessions use signed, HttpOnly cookies. Login attempts are rate limited.
- Prices are re-checked on the server, so customers cannot change an order's total.
- Photos are stored in the database (about 100-250 KB each) and served from /api/img.

## Local test (optional)
    node test/dev.js     # fake database, site on http://localhost:9700
