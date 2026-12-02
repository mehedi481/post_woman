-- CreateTable
CREATE TABLE `test_result` (
    `id` VARCHAR(32) NOT NULL,
    `historyId` VARCHAR(32) NOT NULL,
    `name` VARCHAR(500) NOT NULL,
    `passed` BOOLEAN NOT NULL,
    `errorMessage` TEXT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,

    INDEX `test_result_historyId_idx`(`historyId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cookie` (
    `id` VARCHAR(32) NOT NULL,
    `workspaceId` VARCHAR(32) NOT NULL,
    `userId` VARCHAR(64) NOT NULL,
    `domain` VARCHAR(255) NOT NULL,
    `path` VARCHAR(1024) NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `cookieKey` CHAR(64) NOT NULL,
    `valueEnc` TEXT NOT NULL,
    `expiresAt` DATETIME(3) NULL,
    `secure` BOOLEAN NOT NULL DEFAULT false,
    `httpOnly` BOOLEAN NOT NULL DEFAULT false,
    `sameSite` VARCHAR(8) NULL,
    `hostOnly` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `cookie_workspaceId_userId_idx`(`workspaceId`, `userId`),
    UNIQUE INDEX `cookie_workspaceId_userId_cookieKey_key`(`workspaceId`, `userId`, `cookieKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `websocket_session` (
    `id` VARCHAR(32) NOT NULL,
    `workspaceId` VARCHAR(32) NOT NULL,
    `userId` VARCHAR(64) NOT NULL,
    `url` TEXT NOT NULL,
    `connectedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `closedAt` DATETIME(3) NULL,
    `closeCode` INTEGER NULL,
    `messagesSent` INTEGER NOT NULL DEFAULT 0,
    `messagesReceived` INTEGER NOT NULL DEFAULT 0,

    INDEX `websocket_session_workspaceId_userId_connectedAt_idx`(`workspaceId`, `userId`, `connectedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `test_result` ADD CONSTRAINT `test_result_historyId_fkey` FOREIGN KEY (`historyId`) REFERENCES `request_history`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cookie` ADD CONSTRAINT `cookie_workspaceId_fkey` FOREIGN KEY (`workspaceId`) REFERENCES `workspace`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cookie` ADD CONSTRAINT `cookie_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `websocket_session` ADD CONSTRAINT `websocket_session_workspaceId_fkey` FOREIGN KEY (`workspaceId`) REFERENCES `workspace`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `websocket_session` ADD CONSTRAINT `websocket_session_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
