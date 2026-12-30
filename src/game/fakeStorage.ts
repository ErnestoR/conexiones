/** For tests: a browser's storage, in which every saved key is also a property. `full` lets it save nothing new. */
export function fakeStorage(full = () => false): Storage {
	return Object.create({
		getItem(this: Storage, key: string) {
			return Object.hasOwn(this, key) ? this[key] : null;
		},
		setItem(this: Storage, key: string, value: string) {
			if (full()) throw new Error("QuotaExceededError");
			this[key] = value;
		},
		removeItem(this: Storage, key: string) {
			delete this[key];
		},
	});
}
