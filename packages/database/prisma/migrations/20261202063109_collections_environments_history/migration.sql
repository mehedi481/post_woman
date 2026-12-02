-- CreateTable
CREATE TABLE `collection` (
    `id` VARCHAR(32) NOT NULL,
    `workspaceId` VARCHAR(32) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `description` TEXT NULL,
    `authConfigEnc` TEXT NULL,
    `scripts` JSON NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 1,
    `createdById` VARCHAR(64) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    INDEX `collection_workspaceId_deletedAt_position_idx`(`workspaceId`, `deletedAt`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `folder` (
    `id` VARCHAR(32) NOT NULL,
    `workspaceId` VARCHAR(32) NOT NULL,
    `collectionId` VARCHAR(32) NOT NULL,
    `parentFolderId` VARCHAR(32) NULL,
    `name` VARCHAR(200) NOT NULL,
    `authConfigEnc` TEXT NULL,
    `scripts` JSON NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 1,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    INDEX `folder_collectionId_parentFolderId_position_idx`(`collectionId`, `parentFolderId`, `position`),
    INDEX `folder_workspaceId_idx`(`workspaceId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `request` (
    `id` VARCHAR(32) NOT NULL,
    `workspaceId` VARCHAR(32) NOT NULL,
    `collectionId` VARCHAR(32) NOT NULL,
    `folderId` VARCHAR(32) NULL,
    `name` VARCHAR(200) NOT NULL,
    `method` ENUM('GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS') NOT NULL,
    `url` TEXT NOT NULL,
    `params` JSON NOT NULL,
    `headers` JSON NOT NULL,
    `body` JSON NOT NULL,
    `settings` JSON NOT NULL,
    `scripts` JSON NOT NULL,
    `authConfigEnc` TEXT NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 1,
    `createdById` VARCHAR(64) NULL,
    `updatedById` VARCHAR(64) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    INDEX `request_collectionId_folderId_position_idx`(`collectionId`, `folderId`, `position`),
    INDEX `request_workspaceId_deletedAt_idx`(`workspaceId`, `deletedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `request_version` (
    `id` VARCHAR(32) NOT NULL,
    `requestId` VARCHAR(32) NOT NULL,
    `version` INTEGER NOT NULL,
    `snapshotEnc` MEDIUMTEXT NOT NULL,
    `authorId` VARCHAR(64) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `request_version_requestId_version_key`(`requestId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `environment` (
    `id` VARCHAR(32) NOT NULL,
    `workspaceId` VARCHAR(32) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `kind` ENUM('STANDARD', 'GLOBALS') NOT NULL DEFAULT 'STANDARD',
    `globalsKey` VARCHAR(16) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    INDEX `environment_workspaceId_deletedAt_idx`(`workspaceId`, `deletedAt`),
    UNIQUE INDEX `environment_workspaceId_globalsKey_key`(`workspaceId`, `globalsKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `environment_variable` (
    `id` VARCHAR(32) NOT NULL,
    `environmentId` VARCHAR(32) NOT NULL,
    `key` VARCHAR(255) NOT NULL,
    `initialValue` TEXT NULL,
    `initialValueEnc` TEXT NULL,
    `isSecret` BOOLEAN NOT NULL DEFAULT false,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `description` VARCHAR(1000) NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `environment_variable_environmentId_key_key`(`environmentId`, `key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `collection_variable` (
    `id` VARCHAR(32) NOT NULL,
    `collectionId` VARCHAR(32) NOT NULL,
    `key` VARCHAR(255) NOT NULL,
    `initialValue` TEXT NULL,
    `initialValueEnc` TEXT NULL,
    `isSecret` BOOLEAN NOT NULL DEFAULT false,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `description` VARCHAR(1000) NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `collection_variable_collectionId_key_key`(`collectionId`, `key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `variable_current_value` (
    `id` VARCHAR(32) NOT NULL,
    `userId` VARCHAR(64) NOT NULL,
    `environmentVariableId` VARCHAR(32) NULL,
    `collectionVariableId` VARCHAR(32) NULL,
    `valueEnc` TEXT NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `variable_current_value_userId_environmentVariableId_key`(`userId`, `environmentVariableId`),
    UNIQUE INDEX `variable_current_value_userId_collectionVariableId_key`(`userId`, `collectionVariableId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `request_history` (
    `id` VARCHAR(32) NOT NULL,
    `workspaceId` VARCHAR(32) NOT NULL,
    `userId` VARCHAR(64) NOT NULL,
    `requestId` VARCHAR(32) NULL,
    `method` VARCHAR(10) NOT NULL,
    `url` TEXT NOT NULL,
    `status` INTEGER NULL,
    `errorCode` VARCHAR(64) NULL,
    `durationMs` INTEGER NOT NULL,
    `responseSize` INTEGER NOT NULL DEFAULT 0,
    `snapshotEnc` MEDIUMTEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `request_history_workspaceId_userId_createdAt_idx`(`workspaceId`, `userId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `collection` ADD CONSTRAINT `collection_workspaceId_fkey` FOREIGN KEY (`workspaceId`) REFERENCES `workspace`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `folder` ADD CONSTRAINT `folder_workspaceId_fkey` FOREIGN KEY (`workspaceId`) REFERENCES `workspace`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `folder` ADD CONSTRAINT `folder_collectionId_fkey` FOREIGN KEY (`collectionId`) REFERENCES `collection`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `folder` ADD CONSTRAINT `folder_parentFolderId_fkey` FOREIGN KEY (`parentFolderId`) REFERENCES `folder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `request` ADD CONSTRAINT `request_workspaceId_fkey` FOREIGN KEY (`workspaceId`) REFERENCES `workspace`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `request` ADD CONSTRAINT `request_collectionId_fkey` FOREIGN KEY (`collectionId`) REFERENCES `collection`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `request` ADD CONSTRAINT `request_folderId_fkey` FOREIGN KEY (`folderId`) REFERENCES `folder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `request` ADD CONSTRAINT `request_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `request` ADD CONSTRAINT `request_updatedById_fkey` FOREIGN KEY (`updatedById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `request_version` ADD CONSTRAINT `request_version_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `request`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `request_version` ADD CONSTRAINT `request_version_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `environment` ADD CONSTRAINT `environment_workspaceId_fkey` FOREIGN KEY (`workspaceId`) REFERENCES `workspace`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `environment_variable` ADD CONSTRAINT `environment_variable_environmentId_fkey` FOREIGN KEY (`environmentId`) REFERENCES `environment`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `collection_variable` ADD CONSTRAINT `collection_variable_collectionId_fkey` FOREIGN KEY (`collectionId`) REFERENCES `collection`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `variable_current_value` ADD CONSTRAINT `variable_current_value_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `variable_current_value` ADD CONSTRAINT `variable_current_value_environmentVariableId_fkey` FOREIGN KEY (`environmentVariableId`) REFERENCES `environment_variable`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `variable_current_value` ADD CONSTRAINT `variable_current_value_collectionVariableId_fkey` FOREIGN KEY (`collectionVariableId`) REFERENCES `collection_variable`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `request_history` ADD CONSTRAINT `request_history_workspaceId_fkey` FOREIGN KEY (`workspaceId`) REFERENCES `workspace`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `request_history` ADD CONSTRAINT `request_history_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `request_history` ADD CONSTRAINT `request_history_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `request`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
