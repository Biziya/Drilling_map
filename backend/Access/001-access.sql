-- DBA only. Run once in a NEW, dedicated application database using SSMS with stop-on-error.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF OBJECT_ID('dbo.DRILLING_PROGRESS') IS NOT NULL OR SCHEMA_ID('access') IS NOT NULL
    THROW 50001, 'Use an empty, dedicated access database.', 1;
EXEC('CREATE SCHEMA [access]');
CREATE TABLE [access].Users (
    Id int IDENTITY PRIMARY KEY, WindowsSid varchar(184) NOT NULL UNIQUE,
    WindowsIdentity nvarchar(256) NOT NULL UNIQUE, Username nvarchar(128) NOT NULL, Domain nvarchar(128) NOT NULL,
    DisplayName nvarchar(256), Email nvarchar(320), Department nvarchar(256),
    IsActive bit NOT NULL DEFAULT 0, HasAccess bit NOT NULL DEFAULT 0,
    OfflineAccessAllowed bit NOT NULL DEFAULT 0, LastLoginAt datetime2,
    CreatedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME(), CreatedBy sysname NOT NULL DEFAULT ORIGINAL_LOGIN(),
    UpdatedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME(), UpdatedBy sysname NOT NULL DEFAULT ORIGINAL_LOGIN()
);
CREATE TABLE [access].Roles (
    Id int IDENTITY PRIMARY KEY, Name nvarchar(100) NOT NULL UNIQUE, Description nvarchar(500),
    IsActive bit NOT NULL DEFAULT 1
);
CREATE TABLE [access].Permissions (
    Id int IDENTITY PRIMARY KEY, Name varchar(100) NOT NULL UNIQUE, Description nvarchar(500)
);
CREATE TABLE [access].UserRoles (
    UserId int REFERENCES [access].Users(Id), RoleId int REFERENCES [access].Roles(Id),
    PRIMARY KEY (UserId, RoleId)
);
CREATE TABLE [access].RolePermissions (
    RoleId int REFERENCES [access].Roles(Id), PermissionId int REFERENCES [access].Permissions(Id),
    PRIMARY KEY (RoleId, PermissionId)
);
CREATE TABLE [access].AuditLogs (
    Id bigint IDENTITY PRIMARY KEY, UserId int NULL, WindowsIdentity nvarchar(256),
    Action nvarchar(100) NOT NULL, Result nvarchar(100) NOT NULL,
    EntityType nvarchar(100), EntityId varchar(100), Details nvarchar(512),
    [Timestamp] datetime2 NOT NULL DEFAULT SYSUTCDATETIME()
);
INSERT [access].Permissions(Name) VALUES ('data.read'), ('data.export'), ('data.upload');
EXEC(N'CREATE TRIGGER [access].TrackUsers ON [access].Users AFTER INSERT, UPDATE, DELETE AS
BEGIN
    SET NOCOUNT ON;
    IF TRIGGER_NESTLEVEL() > 1 RETURN;
    IF UPDATE(WindowsSid) AND EXISTS (SELECT 1 FROM deleted)
        THROW 50002, ''Create a new user for a different SID.'', 1;
    IF UPDATE(LastLoginAt) AND EXISTS(SELECT 1 FROM deleted)
        AND NOT (UPDATE(IsActive) OR UPDATE(HasAccess) OR UPDATE(OfflineAccessAllowed)
          OR UPDATE(WindowsIdentity) OR UPDATE(WindowsSid) OR UPDATE(Username) OR UPDATE(Domain)
          OR UPDATE(DisplayName) OR UPDATE(Email) OR UPDATE(Department)
          OR UPDATE(CreatedAt) OR UPDATE(CreatedBy) OR UPDATE(UpdatedBy) OR UPDATE(UpdatedAt)) RETURN;
    UPDATE u SET CreatedBy = COALESCE(d.CreatedBy, ORIGINAL_LOGIN()),
        CreatedAt = COALESCE(d.CreatedAt, SYSUTCDATETIME()),
        UpdatedBy = ORIGINAL_LOGIN(), UpdatedAt = SYSUTCDATETIME()
    FROM [access].Users u JOIN inserted i ON i.Id=u.Id LEFT JOIN deleted d ON d.Id=i.Id;
    INSERT [access].AuditLogs(WindowsIdentity, Action, Result, EntityType, EntityId)
    SELECT ORIGINAL_LOGIN(), CASE WHEN i.Id IS NULL THEN ''Deleted'' WHEN d.Id IS NULL THEN ''Created'' ELSE ''Modified'' END,
        ''Success'', ''Users'', COALESCE(i.Id,d.Id)
    FROM inserted i FULL JOIN deleted d ON i.Id=d.Id;
END');
EXEC(N'CREATE TRIGGER [access].TrackRoles ON [access].Roles AFTER INSERT, UPDATE, DELETE AS
BEGIN
    SET NOCOUNT ON;

    INSERT [access].AuditLogs(WindowsIdentity, Action, Result, EntityType, EntityId)
    SELECT ORIGINAL_LOGIN(), CASE WHEN i.Id IS NULL THEN ''Deleted'' WHEN d.Id IS NULL THEN ''Created'' ELSE ''Modified'' END,
        ''Success'', ''Roles'', COALESCE(i.Id,d.Id)
    FROM inserted i FULL JOIN deleted d ON i.Id=d.Id;
END');
EXEC(N'CREATE TRIGGER [access].TrackPermissions ON [access].Permissions AFTER INSERT, UPDATE, DELETE AS
BEGIN
    SET NOCOUNT ON;

    INSERT [access].AuditLogs(WindowsIdentity, Action, Result, EntityType, EntityId)
    SELECT ORIGINAL_LOGIN(), CASE WHEN i.Id IS NULL THEN ''Deleted'' WHEN d.Id IS NULL THEN ''Created'' ELSE ''Modified'' END,
        ''Success'', ''Permissions'', COALESCE(i.Id,d.Id)
    FROM inserted i FULL JOIN deleted d ON i.Id=d.Id;
END');
EXEC(N'CREATE TRIGGER [access].TrackUserRoles ON [access].UserRoles AFTER INSERT, UPDATE, DELETE AS
BEGIN
    SET NOCOUNT ON;

    INSERT [access].AuditLogs(WindowsIdentity, Action, Result, EntityType, EntityId)
    SELECT ORIGINAL_LOGIN(), CASE WHEN i.UserId IS NULL THEN ''Deleted'' WHEN d.UserId IS NULL THEN ''Created'' ELSE ''Modified'' END,
        ''Success'', ''UserRoles'', CONCAT(COALESCE(i.UserId,d.UserId), '':'', COALESCE(i.RoleId,d.RoleId))
    FROM inserted i FULL JOIN deleted d ON i.UserId=d.UserId AND i.RoleId=d.RoleId;
END');
EXEC(N'CREATE TRIGGER [access].TrackRolePermissions ON [access].RolePermissions AFTER INSERT, UPDATE, DELETE AS
BEGIN
    SET NOCOUNT ON;

    INSERT [access].AuditLogs(WindowsIdentity, Action, Result, EntityType, EntityId)
    SELECT ORIGINAL_LOGIN(), CASE WHEN i.RoleId IS NULL THEN ''Deleted'' WHEN d.RoleId IS NULL THEN ''Created'' ELSE ''Modified'' END,
        ''Success'', ''RolePermissions'', CONCAT(COALESCE(i.RoleId,d.RoleId), '':'', COALESCE(i.PermissionId,d.PermissionId))
    FROM inserted i FULL JOIN deleted d ON i.RoleId=d.RoleId AND i.PermissionId=d.PermissionId;
END');
CREATE ROLE AccessRuntime;
GRANT SELECT ON [access].Users TO AccessRuntime;
GRANT SELECT ON [access].Roles TO AccessRuntime;
GRANT SELECT ON [access].Permissions TO AccessRuntime;
GRANT SELECT ON [access].UserRoles TO AccessRuntime;
GRANT SELECT ON [access].RolePermissions TO AccessRuntime;
GRANT UPDATE (LastLoginAt) ON [access].Users TO AccessRuntime;
GRANT INSERT ON [access].AuditLogs TO AccessRuntime;
COMMIT;
