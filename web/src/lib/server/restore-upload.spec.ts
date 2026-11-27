import { describe, expect, it } from 'vitest';
import { RESTORE_MAX_BYTES, readRestoreUpload } from './restore-upload.ts';

async function post(form: FormData, length?: string): Promise<Request> {
	const probe = new Request('https://web.example/profile/data', { method: 'POST', body: form });
	const body = await probe.arrayBuffer();
	const headers = new Headers(probe.headers);
	headers.set('content-length', length ?? String(body.byteLength));
	return new Request('https://web.example/profile/data', { method: 'POST', body, headers });
}

function file(text: string): File {
	return new File([text], 'records.json', { type: 'application/json' });
}

describe('readRestoreUpload', () => {
	it('takes a logbook at the jump cap (about 15 MiB) and refuses past 40 MiB', () => {
		expect(RESTORE_MAX_BYTES).toBe(40 * 1024 * 1024);
	});

	it('passes the file through byte for byte with the code', async () => {
		const form = new FormData();
		form.set('archive', file('{ "a" : 1 }'));
		form.set('code', '123456');
		const upload = await readRestoreUpload(await post(form), { need: 'code' });
		expect(upload.ok).toBe(true);
		if (upload.ok) {
			expect(upload.bytes).toBeInstanceOf(Blob);
			expect(await upload.bytes.text()).toBe('{ "a" : 1 }');
			expect(upload.code).toBe('123456');
		}
	});

	it('refuses an oversized declaration before reading the body', async () => {
		const form = new FormData();
		form.set('archive', file('{}'));
		const upload = await readRestoreUpload(await post(form, String(RESTORE_MAX_BYTES * 2)), {
			need: 'nothing'
		});
		expect(upload).toEqual({ ok: false, error: 'archive_too_large', status: 413 });
	});

	it('needs a file, and a code to restore', async () => {
		const empty = new FormData();
		empty.set('code', '123456');
		expect(await readRestoreUpload(await post(empty), { need: 'code' })).toMatchObject({
			ok: false,
			error: 'file_required'
		});
		const noCode = new FormData();
		noCode.set('archive', file('{}'));
		expect(await readRestoreUpload(await post(noCode), { need: 'code' })).toMatchObject({
			ok: false,
			error: 'code_required'
		});
		expect((await readRestoreUpload(await post(noCode), { need: 'nothing' })).ok).toBe(true);
	});

	it('removes stray spaces from a code copied out of the email', async () => {
		const form = new FormData();
		form.set('archive', file('{}'));
		form.set('code', ' 123 456 ');
		expect(await readRestoreUpload(await post(form), { need: 'code' })).toMatchObject({
			ok: true,
			code: '123456'
		});
	});
});
