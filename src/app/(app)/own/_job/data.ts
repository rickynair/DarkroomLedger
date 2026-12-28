import { cache } from "react";
import { getBooking } from "@/lib/bookings";

/** A job by its URL id: digits only and within int range. Cached, so the 404 check and the page share one read. */
export const getJob = cache(async (id: string) => (/^\d{1,9}$/.test(id) ? getBooking(Number(id)) : null));
