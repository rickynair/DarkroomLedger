export const OWNER = { email: "owner@darkroom.test", password: "develop-1234" };
export const uid = (p: string) => `${p} ${Date.now()}${Math.floor(Math.random() * 1000)}`;
