/**
 * Domain Entity Template
 *
 * Use this template when creating new domain entities following
 * clean architecture patterns. Adapt the names, fields, and
 * business rules to your specific domain.
 *
 * Architecture layers:
 * 1. Domain Events (types) — immutable event records
 * 2. Value Objects (readonly classes) — validated, immutable values
 * 3. Entity (interface) — identity-based data shape
 * 4. Domain Model (object literal) — business logic and state transitions
 * 5. Repository Port (interface) — persistence contract
 * 6. Domain Errors — typed error hierarchy
 */

// ============================================================================
// Domain Errors
// ============================================================================

import { DomainError, BusinessRuleError } from '@/domain/errors'

/**
 * Domain-specific error for this entity.
 * Extends BusinessRuleError (422) so handleServiceError() maps it automatically.
 */
export class EntityBusinessError extends BusinessRuleError {
    constructor(message: string) {
        super(message)
        this.name = 'EntityBusinessError'
    }
}

// ============================================================================
// Domain Events (Types)
// ============================================================================

/**
 * Base interface for domain events.
 * Events are immutable records of something that happened.
 */
interface DomainEvent {
    readonly type: string
    readonly entityId: string
    readonly occurredAt: Date
}

interface EntityCreatedEvent extends DomainEvent {
    readonly type: 'ENTITY_CREATED'
}

interface EntityStatusChangedEvent extends DomainEvent {
    readonly type: 'ENTITY_STATUS_CHANGED'
    readonly previousStatus: EntityStatus
    readonly newStatus: EntityStatus
}

type EntityEvent = EntityCreatedEvent | EntityStatusChangedEvent

// ============================================================================
// Value Objects (Immutable)
// ============================================================================

/**
 * Value Object example — validated at construction, immutable.
 *
 * Characteristics:
 * - Private constructor forces use of factory method
 * - All fields are readonly
 * - Equality is structural (by value, not identity)
 * - Validated on creation — invalid state is impossible
 */
class EntityPriority {
    private constructor(
        readonly category: string,
        readonly level: number
    ) {}

    static create(category: string, level: number): EntityPriority {
        if (!category || category.trim().length === 0) {
            throw new EntityBusinessError('Category cannot be empty')
        }
        if (level < 1 || level > 5) {
            throw new EntityBusinessError('Priority level must be 1-5')
        }
        return new EntityPriority(category.trim(), level)
    }

    get isHighPriority(): boolean {
        return this.level >= 4
    }

    equals(other: EntityPriority): boolean {
        return this.category === other.category && this.level === other.level
    }
}

// ============================================================================
// Entity Status Enum (as const)
// ============================================================================

/**
 * Entity lifecycle states.
 * Using a const object + type union (project convention) instead of enum.
 */
const ENTITY_STATUS = {
    DRAFT: 'DRAFT',
    ACTIVE: 'ACTIVE',
    ARCHIVED: 'ARCHIVED',
    DELETED: 'DELETED',
} as const

type EntityStatus = (typeof ENTITY_STATUS)[keyof typeof ENTITY_STATUS]

/**
 * Valid state transitions map.
 * Defined separately from the model so it can be tested independently.
 */
const VALID_TRANSITIONS: Record<EntityStatus, readonly EntityStatus[]> = {
    DRAFT: ['ACTIVE', 'DELETED'],
    ACTIVE: ['ARCHIVED', 'DELETED'],
    ARCHIVED: ['ACTIVE', 'DELETED'],
    DELETED: [], // Terminal state
}

function isValidTransition(from: EntityStatus, to: EntityStatus): boolean {
    return (VALID_TRANSITIONS[from] as readonly string[]).includes(to)
}

function getAvailableTransitions(from: EntityStatus): EntityStatus[] {
    return [...VALID_TRANSITIONS[from]]
}

// ============================================================================
// Entity Interface (Domain Port)
// ============================================================================

/**
 * Domain Entity — plain data interface, no framework types.
 *
 * Characteristics:
 * - Identity-based equality (by `id`, not by fields)
 * - No Prisma Decimal, no ORM-specific types
 * - Dates as native Date objects
 */
interface EntityData {
    id: string
    name: string
    status: EntityStatus
    description: string | null
    createdAt: Date
    updatedAt: Date
}

/**
 * Entity with relations for display purposes.
 */
interface EntityWithRelations extends EntityData {
    owner: {
        id: string
        nombre: string
    }
    items: Array<{
        id: string
        value: number // Decimal converted in infrastructure layer
    }>
}

// ============================================================================
// Domain Model (Business Logic)
// ============================================================================

/**
 * Domain Model — encapsulates all business rules for this entity.
 *
 * Pattern: Object literal with methods (not a class).
 * This matches the project convention (see ContratoStateMachine, ComisionModel).
 *
 * Why object literal instead of class:
 * - No instance state needed (operates on entity data passed as params)
 * - Naturally tree-shakeable
 * - Easy to test (pure functions)
 */
const EntityModel = {
    /**
     * Validates a state transition. Throws if invalid.
     */
    validateTransition(currentStatus: EntityStatus, newStatus: EntityStatus): void {
        if (!isValidTransition(currentStatus, newStatus)) {
            const available = getAvailableTransitions(currentStatus)
            throw new EntityBusinessError(
                `Cannot transition from ${currentStatus} to ${newStatus}. ` +
                `Valid transitions: ${available.join(', ') || 'none (terminal state)'}`
            )
        }
    },

    /**
     * Determines dates to set when transitioning.
     */
    getDatesForTransition(newStatus: EntityStatus): Record<string, Date> {
        const now = new Date()
        switch (newStatus) {
            case 'ACTIVE':
                return { activatedAt: now }
            case 'ARCHIVED':
                return { archivedAt: now }
            default:
                return {}
        }
    },

    /**
     * Whether the entity can be edited (only in DRAFT).
     */
    canEdit(status: EntityStatus): boolean {
        return status === 'DRAFT'
    },

    /**
     * Whether the entity can be deleted.
     */
    canDelete(status: EntityStatus): boolean {
        return isValidTransition(status, 'DELETED')
    },

    /**
     * Calculate aging (days in current state).
     */
    calculateAging(createdAt: Date): {
        days: number
        alertLevel: 'normal' | 'warning' | 'critical'
    } {
        const now = new Date()
        const days = Math.floor((now.getTime() - createdAt.getTime()) / (1000 * 60 * 60 * 24))

        let alertLevel: 'normal' | 'warning' | 'critical' = 'normal'
        if (days >= 30) alertLevel = 'critical'
        else if (days >= 14) alertLevel = 'warning'

        return { days, alertLevel }
    },

    /**
     * Create a domain event for a status change.
     */
    createStatusChangeEvent(
        entityId: string,
        previousStatus: EntityStatus,
        newStatus: EntityStatus
    ): EntityStatusChangedEvent {
        return {
            type: 'ENTITY_STATUS_CHANGED',
            entityId,
            previousStatus,
            newStatus,
            occurredAt: new Date(),
        }
    },
}

// ============================================================================
// Repository Port (Interface)
// ============================================================================

/**
 * Filters for querying entities.
 */
interface EntityFilters {
    status?: EntityStatus
    ownerId?: string
    search?: string
}

/**
 * Input for creating a new entity.
 */
interface CreateEntityInput {
    name: string
    description?: string | null
    ownerId: string
}

/**
 * Input for updating entity status.
 */
interface UpdateEntityStatusInput {
    status: EntityStatus
    reason?: string
}

/**
 * Output port — defines what the application needs from persistence.
 *
 * The domain layer OWNS this interface.
 * The infrastructure layer (PrismaEntityRepository) IMPLEMENTS it.
 */
interface EntityRepository {
    /**
     * Find all entities matching filters.
     */
    findAll(filters: EntityFilters, limit?: number): Promise<EntityWithRelations[]>

    /**
     * Find entity by ID with relations.
     */
    findById(id: string): Promise<EntityWithRelations | null>

    /**
     * Create a new entity.
     */
    create(data: CreateEntityInput, userId: string): Promise<EntityData>

    /**
     * Update entity status.
     */
    updateStatus(id: string, data: UpdateEntityStatusInput): Promise<EntityData>

    /**
     * Count entities matching filters.
     */
    count(filters: EntityFilters): Promise<number>
}

// ============================================================================
// Exports
// ============================================================================

export {
    // Errors
    EntityBusinessError,

    // Value Objects
    EntityPriority,

    // Status
    ENTITY_STATUS,
    isValidTransition,
    getAvailableTransitions,

    // Domain Model
    EntityModel,
}

export type {
    // Events
    DomainEvent,
    EntityEvent,
    EntityCreatedEvent,
    EntityStatusChangedEvent,

    // Entity
    EntityStatus,
    EntityData,
    EntityWithRelations,

    // Repository Port
    EntityFilters,
    CreateEntityInput,
    UpdateEntityStatusInput,
    EntityRepository,
}
