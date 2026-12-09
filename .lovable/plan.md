# Homepage, navigation, loops and CMS text controls

## 1. Navigation bar
- Remove the Space/Culture animation strip that sits above the navigation.
- New right side of the bar, left to right: Space/Culture switch (with the cursor animation, compact) → Search icon (keeps the expanding search) → Burger menu.
- The burger menu holds Wishlist, Cart, My account (with counts shown as small badges), plus the existing page links on mobile.
- Layer & Loop logo stays first and most prominent on the left.

## 2. Layer & Loop landing homepage (only `/`)
- Whole page becomes all black: no cream/white sections. Space and Culture homepages stay as they are.
- "Choose your world" two-column tiles get a shorter height so both fit in one screen on a 13-inch laptop.
- New full-width cover image linking to the Custom page, placed between Studio projects and Design process, with CMS-editable image, heading and button text.

## 3. Looping sliders everywhere
- Every left/right slider becomes an endless loop in both directions: Design process, Studio projects, Space Edit, Space featured, Shop by category (Space and Culture), Culture Drops, Culture setups and the showcase.
- Built once in the shared rail so all sliders behave the same.

## 4. Space and Culture homepages
- "Shop space" / "Shop culture" become "Shop by category", editable in CMS for each world.
- "The Space edit" and "Drops" headings editable in CMS.
- Culture Drops gets the same centred philosophy-style paragraph (heading + text) as the Space Edit, editable in CMS.
- Button text editable: "Enter collection" (Space) and "See everything" (Culture).
- Remove the coloured borders on the Culture category images, matching the Drops images.
- Category images editable in CMS for both worlds.

## 5. "Objects that shape everyday living"
- Left-align this section's text on the landing, Space and Culture homepages.

## 6. CMS font and size controls
- In each CMS text section, add a font choice and a size choice (e.g. Small / Default / Large / Extra large) for headings and body text.
- Font list: the site's current fonts plus a short set of curated web fonts (serif, sans-serif, display).
- Applies to every text the CMS edits; leaving them unset keeps today's look.

## 7. Cart and wishlist showing one extra item
- First confirm on the live site with an empty browser what the badges show and what is stored.
- Likely causes to check: leftover sample items saved in the browser, or the count adding an extra line. Fix the cause and clear stale sample items once.

## Technical details
- Header: `src/components/site.tsx` + `header-menus.tsx`; world switch moved into header actions.
- Loop: extend `center-rail.tsx` with cloned head/tail items and scroll-position wrap on `scrollend`; respect reduced motion.
- New CMS keys/fields in `src/lib/cms-schema.ts` (`shopTitle`, `dropsTitle`, `dropsText`, `dropsTextTitle`, `editButton`, `customCover`, category image overrides, per-section `style` {font, size}); read via `useContent`.
- Typography: map style values to CSS variables on the section wrapper; fonts loaded from a fixed allow-list.
- Category images: use existing category `image` field in admin taxonomy if present, else add it.
- Cart bug: inspect `src/lib/shop.ts` storage read/merge and badge count.
