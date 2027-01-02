# Manage a Duffel booking

```sh
/opt/hatch/bin/duffel booking-status
/opt/hatch/bin/duffel booking-status ORDER_ID
/opt/hatch/bin/duffel cancellation-quote ORDER_ID
/opt/hatch/bin/duffel cancel-booking QUOTE_ID
```

- `booking-status ORDER_ID` looks up a booking. Without the ID, `booking-status` lists bookings, and matching the trip's dates, route and total identifies the right one before sharing a confirmation number. It checks up to 25 bookings made here, so the list may be incomplete.

- Before offering to cancel or change a booking, run `booking-status ORDER_ID` and look for `actions_not_available`. It says what Duffel can't do with the booking.

- `cancellation-quote` does not cancel. Report its refund amount, refund destination, airline credits and expiry. A null refund amount means the carrier gave no quote, not zero.

- `cancel-booking` rechecks the exact quote and asks for approval once before the irreversible cancellation.

## When Duffel can't cancel or change a booking
<!-- duffel-support-links-only:start -->

- Offer Duffel's support page first, as "Duffel's support" below describes. It is also the next route when Duffel gives no cancellation quote for another reason, or a cancellation stays unconfirmed after `booking-status`.
<!-- duffel-support-links-only:end -->

- Offer to try the airline's website with `browser.browse`, using the booking reference. Say first that an airline may send a booking made through an agency back to the agency. If it does, stop and tell the traveler.

<!-- duffel-order-changes-only:start -->
## Change flights

```sh
/opt/hatch/bin/duffel change-quote ORDER_ID --remove-slice SLICE_ID --add SFO,JFK,2026-12-03
/opt/hatch/bin/duffel change-booking OFFER_ID
```

- Try Duffel first for a booking made here when the traveler wants different dates or times on the same route or a nearby one. It is quicker and more reliable than the airline's website.

- `change-quote` changes nothing. Pass one `--remove-slice` for each flight that changes, using the `data.slices[].id` from `booking-status ORDER_ID`, and one `--add ORIGIN,DESTINATION,YYYY-MM-DD` for each replacement. Leave out `--cabin-class` to keep the booking's cabin; `change-quote` refuses another cabin. The other slices stay as booked.

- Each offer has its change total (negative is a refund), the airline penalty, where a refund goes, its expiry and its new flights. Show the options with those facts.

- `change-booking OFFER_ID` makes the change the traveler picked. It replaces the old flights and cannot be undone. It rechecks the offer first:
  - An offer with `payment_required: false` asks for one approval and confirms the change without a charge.
  - An offer with `payment_required: true` can't be paid here, and its `next_step` says where that change goes.

- After a confirmed change, read `booking-status ORDER_ID` for the updated flights and booking reference before telling the traveler.

- Every other result has a `status`, a `message` and a `next_step`. The `next_step` says what the result means for the booking and what is safe to do next, so follow it. Two things hold across all of them:
  - A result that says the change may have been applied is settled first, by reading `booking-status`. Until then a fresh quote or the airline's website would be a second change.
  - A change the traveler did not approve, or that the permission settings blocked, goes ahead only the way the traveler then chooses.
<!-- duffel-order-changes-only:end -->

<!-- duffel-support-links-only:start -->
## Duffel's support

- Duffel's support page lists the trips booked here through Duffel, offers Duffel's self-service changes and connects the traveler with Duffel's support team. For a booking made here, it is a route beside the airline's website for what this guide can't finish, such as a question for a person. The page carries Duffel's name.

<!-- main-chat-only:start -->

```sh
/opt/hatch/bin/duffel support-link
```

- `support-link` returns one link the traveler approves, as `support_url`. It is the traveler's to open: opening it uses it up, it works once within 24 hours, and anyone holding it can act on the traveler's bookings. Running it again makes a new link after a fresh approval.
<!-- main-chat-only:end -->
<!-- peer-chat-only:start -->

- A support link can change or cancel the owner's Duffel bookings, so it is made in the owner's own chat with Muse. If they want one, suggest they ask there.
<!-- peer-chat-only:end -->
<!-- duffel-support-links-only:end -->

## What the airline handles

- After booking, this connector doesn't add bags or other extras, cancel some passengers or change names, and it doesn't handle pets, unaccompanied minors, check-in or boarding passes. Direct those to the airline instead of improvising with raw APIs.

- Date and time changes also go to the airline unless this guide describes changing flights here.
