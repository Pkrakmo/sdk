import { Logger, ValidationError } from '@protontech/drive-sdk';

import type { Credentials, CredentialsStore } from './interface';
import { parseStoredSnapshot } from './parseCredentials';
import { createSecretBackend, type SecretBackend } from './secretBackend';

const SECRET_NAME = 'auth-session';

export class SecretsSessionStore implements CredentialsStore {
    private readonly secrets: SecretBackend;

    constructor(private readonly logger: Logger, secrets?: SecretBackend) {
        this.secrets = secrets ?? createSecretBackend();
    }

    async load(): Promise<Credentials | null> {
        this.logger.debug(`Loading session ${SECRET_NAME} from secrets`);
        let raw;
        try {
            raw = await this.secrets.getSecret(SECRET_NAME);
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            throw new ValidationError(
                `Failed to load session from secrets (ensure you have secrets available, read the README for more information): ${message}`,
                undefined,
                { cause: error },
            );
        }
        return parseStoredSnapshot(raw);
    }

    async save(snapshot: Credentials): Promise<void> {
        this.logger.debug(`Saving session ${SECRET_NAME} to secrets`);
        await this.secrets.setSecret(SECRET_NAME, JSON.stringify(snapshot));
    }

    async remove(): Promise<void> {
        this.logger.debug(`Removing session ${SECRET_NAME} from secrets`);
        await this.secrets.deleteSecret(SECRET_NAME);
    }
}
