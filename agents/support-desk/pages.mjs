// What the shop tells its customers. The model sees only the titles, and opens a page when it needs
// one. That keeps the text of all the pages out of every request.
//
// So a title has to say what is on its page. The advice on cleaning was once part of "bulbs", and the
// model never found it there. It made up advice of its own instead.

import { REFUND_DAYS } from './rules.mjs';

export const PAGES = {
  delivery: `Delivery
We pack every order within one working day. Small lamps take two to four working days. Floor lamps come with a carrier, who needs up to eight.
We deliver on weekdays in the morning (8 to 12), the afternoon (12 to 5) or the evening (5 to 9). A customer can choose until the parcel is with the driver.
If nobody is home, the driver tries once more on the next working day. After that the parcel waits for a week at the nearest pickup point.`,

  refunds: `Refunds
Customers can get their money back for ${REFUND_DAYS} days after delivery, without giving a reason. We pay first: the refund is made as soon as they ask for it. After that they send the lamp back in its box, with the label from their order page.
The money goes back the way they paid. Most banks need two to five days to show it.
Larger refunds are checked by a colleague first, usually within one working day.
Something that arrived broken after more than ${REFUND_DAYS} days may be covered by the guarantee.`,

  guarantee: `Guarantee
Every lamp has a guarantee of five years from the day it was delivered. It covers the switch, the cable, the socket, the joints and the stand. It does not cover bulbs, or shades that have faded or been torn.
The order number and a short video of the problem are enough. A colleague looks at it and sends a new part or a new lamp.
The guarantee ends if someone changes the wiring.`,

  bulbs: `Bulbs
The desk lamp takes an E14 bulb of at most 8 watts, and the floor lamp an E27 bulb of at most 15 watts. The wall lamp has its light built in.
Neutral white, around 4,000 kelvin, is best for working. For the evening, stay below 2,700.`,

  care: `Care and cleaning
Pull the plug and let the lamp cool down before cleaning it. A soft, dry cloth is enough. Paper shades must stay dry.`,
};
