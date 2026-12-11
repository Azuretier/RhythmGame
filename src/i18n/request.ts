import { getRequestConfig } from 'next-intl/server';
import { routing } from './routing';

type Messages = Record<string, unknown>;

function isRecord(value: unknown): value is Messages {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mergeMessages(base: Messages, override: Messages): Messages {
    const merged: Messages = { ...base };

    for (const [key, value] of Object.entries(override)) {
        if (isRecord(value) && isRecord(merged[key])) {
            merged[key] = mergeMessages(merged[key], value);
        } else {
            merged[key] = value;
        }
    }

    return merged;
}

export default getRequestConfig(async ({ requestLocale }) => {
    // This typically corresponds to the `[locale]` segment
    let locale = await requestLocale;

    // Ensure that a valid locale is used
    if (!locale || !routing.locales.includes(locale as typeof routing.locales[number])) {
        locale = routing.defaultLocale;
    }

    const localeMessages = (await import(`../../messages/${locale}.json`)).default;
    const fallbackMessages = locale === 'en'
        ? localeMessages
        : (await import('../../messages/en.json')).default;

    return {
        locale,
        messages: locale === 'en'
            ? localeMessages
            : mergeMessages(fallbackMessages, localeMessages),
    };
});
