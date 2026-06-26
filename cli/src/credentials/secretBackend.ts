import { spawn } from 'node:child_process';

import { ValidationError } from '@protontech/drive-sdk';

export const SECRET_SERVICE = 'ch.proton.drive/drive-sdk-cli';

const PASS_BACKEND_HELP =
    'The pass secret backend was selected, but `pass` is not installed or not initialized. Install pass and run `pass init <gpg-key-id>`.';
const PASS_NAMESPACE = SECRET_SERVICE;
const SAFE_SECRET_NAME = /^[A-Za-z0-9._@-]+$/;

export interface SecretBackend {
    getSecret(name: string): Promise<string | null>;
    setSecret(name: string, value: string): Promise<void>;
    deleteSecret(name: string): Promise<void>;
}

export function createSecretBackend(): SecretBackend {
    const backend = process.env.PROTON_DRIVE_CLI_SECRET_BACKEND?.toLowerCase() || 'native';
    if (backend === 'native') {
        return new NativeSecretBackend();
    }
    if (backend === 'pass') {
        return new PassSecretBackend();
    }
    throw new ValidationError(
        `Unsupported PROTON_DRIVE_CLI_SECRET_BACKEND "${backend}". Use "native" or "pass".`,
    );
}

export class NativeSecretBackend implements SecretBackend {
    async getSecret(name: string): Promise<string | null> {
        return Bun.secrets.get({ service: SECRET_SERVICE, name });
    }

    async setSecret(name: string, value: string): Promise<void> {
        await Bun.secrets.set({ service: SECRET_SERVICE, name, value });
    }

    async deleteSecret(name: string): Promise<void> {
        await Bun.secrets.delete({ service: SECRET_SERVICE, name });
    }
}

export class PassSecretBackend implements SecretBackend {
    async getSecret(name: string): Promise<string | null> {
        const entry = passEntryName(name);
        const result = await runPass(['show', entry]);
        if (result.code === 0) {
            return result.stdout;
        }
        if (isMissingPassEntry(result.stderr)) {
            return null;
        }
        throw passError('read', result.stderr);
    }

    async setSecret(name: string, value: string): Promise<void> {
        const entry = passEntryName(name);
        const result = await runPass(['insert', '-m', '-f', entry], value);
        if (result.code !== 0) {
            throw passError('write', result.stderr);
        }
    }

    async deleteSecret(name: string): Promise<void> {
        const entry = passEntryName(name);
        const result = await runPass(['rm', '-f', entry]);
        if (result.code !== 0 && !isMissingPassEntry(result.stderr)) {
            throw passError('delete', result.stderr);
        }
    }
}

function passEntryName(name: string): string {
    if (!SAFE_SECRET_NAME.test(name) || name === '.' || name === '..') {
        throw new ValidationError(
            `Invalid secret name "${name}". Secret names may only contain letters, numbers, ".", "_", "@", and "-".`,
        );
    }
    return `${PASS_NAMESPACE}/${name}`;
}

function runPass(args: string[], input?: string): Promise<{ code: number | null; stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
        const child = spawn('pass', args, { stdio: ['pipe', 'pipe', 'pipe'] });
        let stdout = '';
        let stderr = '';

        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        child.stdout.on('data', (chunk: string) => {
            stdout += chunk;
        });
        child.stderr.on('data', (chunk: string) => {
            stderr += chunk;
        });
        child.on('error', (error: NodeJS.ErrnoException) => {
            if (error.code === 'ENOENT') {
                reject(new ValidationError(PASS_BACKEND_HELP, undefined, { cause: error }));
                return;
            }
            reject(error);
        });
        child.on('close', (code) => {
            resolve({ code, stdout, stderr });
        });

        child.stdin.end(input);
    });
}

function isMissingPassEntry(stderr: string): boolean {
    return /is not in the password store/i.test(stderr) || /not found/i.test(stderr);
}

function passError(action: string, stderr: string): ValidationError {
    const detail = stderr.trim();
    if (/password store is empty|try "pass init"|try pass init|not initialized/i.test(detail)) {
        return new ValidationError(PASS_BACKEND_HELP);
    }
    return new ValidationError(
        `Failed to ${action} secret using pass. ${PASS_BACKEND_HELP}${detail ? ` pass reported: ${detail}` : ''}`,
    );
}
