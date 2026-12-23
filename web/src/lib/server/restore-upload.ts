/**
 * Reads a restore upload (#155) without trusting it: the request is refused before
 * parsing when it declares more than the cap, and the file itself must fit 40 MiB (the
 * API's limit; a logbook at the 20,000-jump cap exports at about 15 MiB). The file is
 * passed on unchanged and uncopied; the API validates and fingerprints it.
 */
export const RESTORE_MAX_BYTES = 40 * 1024 * 1024;
// Multipart framing and the code field on top of the file itself.
const FORM_OVERHEAD_BYTES = 64 * 1024;

export type Upload =
	| { ok: true; bytes: Blob; code: string }
	| { ok: false; error: string; status: number };

export async function readRestoreUpload(
	request: Request,
	{ need }: { need: 'nothing' | 'code' }
): Promise<Upload> {
	const declared = request.headers.get('content-length');
	if (declared === null || !/^\d{1,10}$/.test(declared)) {
		return { ok: false, error: 'file_required', status: 411 };
	}
	if (Number(declared) > RESTORE_MAX_BYTES + FORM_OVERHEAD_BYTES) {
		return { ok: false, error: 'archive_too_large', status: 413 };
	}
	const data = await request.formData();
	const file = data.get('archive');
	if (!(file instanceof File) || file.size === 0) {
		return { ok: false, error: 'file_required', status: 400 };
	}
	if (file.size > RESTORE_MAX_BYTES) return { ok: false, error: 'archive_too_large', status: 413 };
	// The emailed code may carry stray spaces from the email.
	const raw = data.get('code');
	const code = need === 'code' && typeof raw === 'string' ? raw.slice(0, 64).replace(/\s+/g, '').slice(0, 16) : '';
	if (need === 'code' && !code) return { ok: false, error: 'code_required', status: 400 };
	return { ok: true, bytes: file, code };
}
