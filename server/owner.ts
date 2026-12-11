/** Discord user IDs allowed into the owner panel. Checked on the server for every request. */
const OWNER_IDS = ["244738370213773313", "788711032884822018", "1018925082309046322"];

export const isOwner = (userId: string) => OWNER_IDS.includes(userId);
