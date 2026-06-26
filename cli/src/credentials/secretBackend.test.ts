import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';

import { PassSecretBackend } from './secretBackend';

jest.mock('node:child_process', () => ({
    spawn: jest.fn(),
}));

const spawnMock = spawn as jest.MockedFunction<typeof spawn>;

class FakeStream extends EventEmitter {
    setEncoding = jest.fn();
}

class FakeStdin {
    written?: string;

    end = jest.fn((input?: string) => {
        this.written = input;
    });
}

function mockPassResult({ code = 0, stdout = '', stderr = '' } = {}) {
    const child = new EventEmitter() as EventEmitter & {
        stdout: FakeStream;
        stderr: FakeStream;
        stdin: FakeStdin;
    };
    child.stdout = new FakeStream();
    child.stderr = new FakeStream();
    child.stdin = new FakeStdin();
    spawnMock.mockReturnValueOnce(child as unknown as ReturnType<typeof spawn>);

    process.nextTick(() => {
        if (stdout) {
            child.stdout.emit('data', stdout);
        }
        if (stderr) {
            child.stderr.emit('data', stderr);
        }
        child.emit('close', code);
    });

    return child;
}

function mockPassError(error: NodeJS.ErrnoException) {
    const child = new EventEmitter() as EventEmitter & {
        stdout: FakeStream;
        stderr: FakeStream;
        stdin: FakeStdin;
    };
    child.stdout = new FakeStream();
    child.stderr = new FakeStream();
    child.stdin = new FakeStdin();
    spawnMock.mockReturnValueOnce(child as unknown as ReturnType<typeof spawn>);

    process.nextTick(() => {
        child.emit('error', error);
    });
}

describe('PassSecretBackend', () => {
    beforeEach(() => {
        spawnMock.mockReset();
    });

    it('reads a secret with pass show', async () => {
        mockPassResult({ stdout: '{"session":"value"}' });

        await expect(new PassSecretBackend().getSecret('auth-session')).resolves.toBe('{"session":"value"}');
        expect(spawnMock).toHaveBeenCalledWith(
            'pass',
            ['show', 'ch.proton.drive/drive-sdk-cli/auth-session'],
            { stdio: ['pipe', 'pipe', 'pipe'] },
        );
    });

    it('returns null when pass reports a missing entry', async () => {
        mockPassResult({
            code: 1,
            stderr: 'Error: ch.proton.drive/drive-sdk-cli/auth-session is not in the password store.',
        });

        await expect(new PassSecretBackend().getSecret('auth-session')).resolves.toBeNull();
    });

    it('writes a secret via stdin with pass insert', async () => {
        const child = mockPassResult();

        await new PassSecretBackend().setSecret('auth-session', 'secret-value');

        expect(spawnMock).toHaveBeenCalledWith(
            'pass',
            ['insert', '-m', '-f', 'ch.proton.drive/drive-sdk-cli/auth-session'],
            { stdio: ['pipe', 'pipe', 'pipe'] },
        );
        expect(child.stdin.end).toHaveBeenCalledWith('secret-value');
    });

    it('deletes a secret with pass rm', async () => {
        mockPassResult();

        await new PassSecretBackend().deleteSecret('auth-session');

        expect(spawnMock).toHaveBeenCalledWith(
            'pass',
            ['rm', '-f', 'ch.proton.drive/drive-sdk-cli/auth-session'],
            { stdio: ['pipe', 'pipe', 'pipe'] },
        );
    });

    it('reports a helpful error when pass is missing', async () => {
        const error = new Error('spawn pass ENOENT') as NodeJS.ErrnoException;
        error.code = 'ENOENT';
        mockPassError(error);

        await expect(new PassSecretBackend().getSecret('auth-session')).rejects.toThrow(
            'Install pass and run `pass init <gpg-key-id>`',
        );
    });

    it('reports a helpful error when pass is not initialized', async () => {
        mockPassResult({
            code: 1,
            stderr: 'Error: password store is empty. Try "pass init".',
        });

        await expect(new PassSecretBackend().setSecret('auth-session', 'secret-value')).rejects.toThrow(
            'Install pass and run `pass init <gpg-key-id>`',
        );
    });

    it('rejects secret names that could escape the pass namespace', async () => {
        await expect(new PassSecretBackend().getSecret('../auth-session')).rejects.toThrow('Invalid secret name');
        expect(spawnMock).not.toHaveBeenCalled();
    });
});
