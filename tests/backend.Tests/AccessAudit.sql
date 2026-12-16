-- Run only in a disposable test copy after 001-access.sql. No persistent changes.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
DECLARE @unique nvarchar(36) = CONVERT(nvarchar(36), NEWID());
INSERT [access].Users (WindowsIdentity, WindowsSid, Username, Domain, CreatedBy, UpdatedBy)
VALUES (@unique, @unique, @unique, 'fixture', 'forged', 'forged');
DECLARE @id int = SCOPE_IDENTITY();
DECLARE @created datetime2 = (SELECT CreatedAt FROM [access].Users WHERE Id = @id);
IF EXISTS (SELECT 1 FROM [access].Users WHERE Id = @id AND
    (IsActive = 1 OR HasAccess = 1 OR OfflineAccessAllowed = 1 OR CreatedBy <> ORIGINAL_LOGIN() OR UpdatedBy <> ORIGINAL_LOGIN()))
    THROW 51000, 'Unsafe user defaults or forged creator.', 1;
UPDATE [access].Users SET CreatedBy = 'forged', UpdatedBy = 'forged',
    CreatedAt = '20000101', UpdatedAt = '20000101', HasAccess = 1 WHERE Id = @id;
IF NOT EXISTS (SELECT 1 FROM [access].Users WHERE Id = @id AND CreatedAt = @created
    AND UpdatedAt >= @created AND UpdatedBy = ORIGINAL_LOGIN() AND CreatedBy = ORIGINAL_LOGIN())
    THROW 51001, 'Creation or modification metadata invalid.', 1;
IF (SELECT COUNT(*) FROM [access].AuditLogs WHERE EntityType = 'Users' AND EntityId = CONVERT(varchar(100), @id)
    AND WindowsIdentity = ORIGINAL_LOGIN() AND Action IN ('Created','Modified')) <> 2
    THROW 51002, 'Audit rows missing.', 1;
ROLLBACK;
