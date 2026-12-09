import { toast } from 'svoast';
import type { ToastFunctionOptions } from 'svoast';

export const TRANSIENT_TOAST_DURATION = 10_000;

type ToastId = number;
type ToastEmitter = (message: string, opts?: ToastFunctionOptions) => ToastId | void;

const keyedToasts = new Map<string, ToastId>();

function emit(emitter: ToastEmitter, message: string, opts: ToastFunctionOptions) {
	if (!message.trim()) return null;
	const id = emitter(message, opts);
	return typeof id === 'number' ? id : null;
}

export function dismissToast(id: ToastId | null | undefined) {
	if (id === null || id === undefined) return;
	toast.removeById(id);
}

export function dismissKeyedToast(key: string) {
	const id = keyedToasts.get(key);
	if (id !== undefined) {
		toast.removeById(id);
		keyedToasts.delete(key);
	}
}

export function showPersistentError(message: string, key?: string) {
	if (key) {
		const existingId = keyedToasts.get(key);
		if (existingId !== undefined) return existingId;
	}

	const id = emit(toast.error as ToastEmitter, message, {
		closable: true,
		infinite: true
	});

	if (key && id !== null) keyedToasts.set(key, id);
	return id;
}

export function showTransientError(message: string) {
	return emit(toast.error as ToastEmitter, message, {
		closable: true,
		duration: TRANSIENT_TOAST_DURATION
	});
}

export function showSuccessToast(message: string) {
	return emit(toast.success as ToastEmitter, message, {
		closable: true,
		duration: TRANSIENT_TOAST_DURATION
	});
}

export function showInfoToast(message: string) {
	return emit(toast.info as ToastEmitter, message, {
		closable: true,
		duration: TRANSIENT_TOAST_DURATION
	});
}

export function showWarningToast(message: string) {
	return emit(toast.warning as ToastEmitter, message, {
		closable: true,
		duration: TRANSIENT_TOAST_DURATION
	});
}
