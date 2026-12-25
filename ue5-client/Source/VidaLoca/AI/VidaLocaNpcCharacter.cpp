#include "VidaLocaNpcCharacter.h"
#include "Components/CapsuleComponent.h"
#include "Engine/DamageEvents.h"
#include "Engine/World.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerController.h"
#include "Gameplay/VidaLocaEffectsSubsystem.h"
#include "Kismet/GameplayStatics.h"

AVidaLocaNpcCharacter::AVidaLocaNpcCharacter()
{
	PrimaryActorTick.bCanEverTick = true;

	GetCapsuleComponent()->InitCapsuleSize(38.0f, 92.0f);

	UCharacterMovementComponent* MoveComp = GetCharacterMovement();
	MoveComp->bOrientRotationToMovement = true;
	MoveComp->RotationRate = FRotator(0.0f, 420.0f, 0.0f);
	MoveComp->MaxWalkSpeed = PatrolWalkSpeed;

	AutoPossessAI = EAutoPossessAI::PlacedInWorldOrSpawned;
}

void AVidaLocaNpcCharacter::BeginPlay()
{
	Super::BeginPlay();
	CurrentHealth = MaxHealth;
	bIsDead = false;
	PatrolAnchor = GetActorLocation();
	ConfigureRole(NpcRole);
	PickNextPatrolGoal();
}

void AVidaLocaNpcCharacter::ConfigureRole(EVidaLocaNpcRole InRole)
{
	NpcRole = InRole;
	Tags.Remove(TEXT("StreetTarget"));

	if (NpcRole == EVidaLocaNpcRole::Civilian)
	{
		BehaviorState = EVidaLocaNpcBehavior::Patrol;
		GetCharacterMovement()->MaxWalkSpeed = PatrolWalkSpeed;
		return;
	}

	Tags.AddUnique(TEXT("StreetTarget"));
	if (NpcRole == EVidaLocaNpcRole::PoliceOfficer || NpcRole == EVidaLocaNpcRole::SwatUnit)
	{
		PursuitSprintSpeed = (NpcRole == EVidaLocaNpcRole::SwatUnit) ? 530.0f : 475.0f;
		BehaviorState = PursuitTarget.IsValid() ? EVidaLocaNpcBehavior::Pursue : EVidaLocaNpcBehavior::Patrol;
	}
	else
	{
		BehaviorState = EVidaLocaNpcBehavior::Patrol;
	}
}

void AVidaLocaNpcCharacter::SetPursuitTarget(AActor* TargetActor)
{
	PursuitTarget = TargetActor;
	if (NpcRole != EVidaLocaNpcRole::Civilian && TargetActor)
	{
		BehaviorState = EVidaLocaNpcBehavior::Pursue;
	}
}

void AVidaLocaNpcCharacter::AlertGunshot(const FVector& ShotOriginCm, AActor* InstigatorActor)
{
	if (bIsDead)
	{
		return;
	}

	const float Dist = FVector::Dist(GetActorLocation(), ShotOriginCm);
	if (NpcRole == EVidaLocaNpcRole::Civilian && Dist < 2800.0f)
	{
		BehaviorState = EVidaLocaNpcBehavior::Flee;
		FleeSource = ShotOriginCm;
		FleeExpiresSec = FPlatformTime::Seconds() + 8.0;
		GetCharacterMovement()->MaxWalkSpeed = PursuitSprintSpeed;
		return;
	}

	if (NpcRole != EVidaLocaNpcRole::Civilian && Dist < 4500.0f)
	{
		AActor* ResolvedTarget = InstigatorActor;
		if (!IsValid(ResolvedTarget))
		{
			if (UWorld* World = GetWorld())
			{
				if (APlayerController* PC = World->GetFirstPlayerController())
				{
					ResolvedTarget = PC->GetPawn();
				}
			}
		}
		if (IsValid(ResolvedTarget))
		{
			SetPursuitTarget(ResolvedTarget);
		}
		else
		{
			BehaviorState = EVidaLocaNpcBehavior::Pursue;
		}
		GetCharacterMovement()->MaxWalkSpeed = PursuitSprintSpeed;
	}
}

float AVidaLocaNpcCharacter::TakeDamage(
	float DamageAmount,
	FDamageEvent const& DamageEvent,
	AController* EventInstigator,
	AActor* DamageCauser)
{
	const float ActualDamage = Super::TakeDamage(DamageAmount, DamageEvent, EventInstigator, DamageCauser);
	AActor* Attacker = DamageCauser ? DamageCauser : (EventInstigator ? EventInstigator->GetPawn() : nullptr);
	ApplyLocalDamage(ActualDamage, Attacker);
	return ActualDamage;
}

void AVidaLocaNpcCharacter::ApplyLocalDamage(float DamageAmount, AActor* DamageCauser)
{
	if (bIsDead || DamageAmount <= 0.0f)
	{
		return;
	}

	CurrentHealth = FMath::Max(0.0f, CurrentHealth - DamageAmount);
	if (CurrentHealth <= 0.0f)
	{
		bIsDead = true;
		Tags.Remove(TEXT("StreetTarget"));
		GetCapsuleComponent()->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		GetCharacterMovement()->DisableMovement();
		SetLifeSpan(4.0f);
		return;
	}

	if (NpcRole == EVidaLocaNpcRole::Civilian)
	{
		AlertGunshot(DamageCauser ? DamageCauser->GetActorLocation() : GetActorLocation(), DamageCauser);
	}
	else if (IsValid(DamageCauser))
	{
		SetPursuitTarget(DamageCauser);
	}
}

void AVidaLocaNpcCharacter::ApplyMeleeHit(float DamageAmount, const FVector& KnockbackImpulse, AActor* InstigatorActor)
{
	if (bIsDead)
	{
		return;
	}
	if (!KnockbackImpulse.IsNearlyZero())
	{
		LaunchCharacter(KnockbackImpulse, true, true);
	}
	ApplyLocalDamage(DamageAmount, InstigatorActor);
}

void AVidaLocaNpcCharacter::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	if (bIsDead)
	{
		return;
	}

	const double Now = FPlatformTime::Seconds();

	if (BehaviorState == EVidaLocaNpcBehavior::Flee)
	{
		if (Now >= FleeExpiresSec)
		{
			BehaviorState = EVidaLocaNpcBehavior::Patrol;
			GetCharacterMovement()->MaxWalkSpeed = PatrolWalkSpeed;
			PickNextPatrolGoal();
			return;
		}
		const FVector AwayDir = (GetActorLocation() - FleeSource).GetSafeNormal2D();
		SteerTowardDirection(AwayDir.IsNearlyZero() ? GetActorForwardVector() : AwayDir, 1.0f);
		return;
	}

	if ((BehaviorState == EVidaLocaNpcBehavior::Pursue || BehaviorState == EVidaLocaNpcBehavior::Engage) && PursuitTarget.IsValid())
	{
		const FVector ToTarget = PursuitTarget->GetActorLocation() - GetActorLocation();
		const float Dist2D = ToTarget.Size2D();
		GetCharacterMovement()->MaxWalkSpeed = PursuitSprintSpeed;

		if (Dist2D > EngageRangeCm)
		{
			BehaviorState = EVidaLocaNpcBehavior::Pursue;
			SteerTowardDirection(ToTarget.GetSafeNormal2D(), 1.0f);
		}
		else
		{
			BehaviorState = EVidaLocaNpcBehavior::Engage;
			const FVector StrafeDir = FVector::CrossProduct(ToTarget.GetSafeNormal2D(), FVector::UpVector);
			SteerTowardDirection(StrafeDir, 0.55f);

			const bool bIsArmed = (NpcRole == EVidaLocaNpcRole::PoliceOfficer || NpcRole == EVidaLocaNpcRole::SwatUnit);
			const float AttackRange = bIsArmed ? EngageRangeCm : 185.0f;
			if (Dist2D <= AttackRange && (Now - LastNpcAttackSec) >= 1.35)
			{
				LastNpcAttackSec = Now;
				const float Dmg = bIsArmed ? 12.0f : 10.0f;
				UGameplayStatics::ApplyDamage(PursuitTarget.Get(), Dmg, GetController(), this, nullptr);
				if (UVidaLocaEffectsSubsystem* Fx = GetGameInstance() ? GetGameInstance()->GetSubsystem<UVidaLocaEffectsSubsystem>() : nullptr)
				{
					if (bIsArmed)
					{
						Fx->PlayGunshot(GetWorld(), GetActorLocation() + FVector(0, 0, 50), EVidaLocaWeaponCategory::Pistol);
					}
					else
					{
						Fx->PlayMeleeImpact(GetWorld(), PursuitTarget->GetActorLocation(), false);
					}
				}
			}
		}
		return;
	}

	GetCharacterMovement()->MaxWalkSpeed = PatrolWalkSpeed;
	const float DistGoal = FVector::Dist2D(GetActorLocation(), CurrentMoveGoal);
	if (DistGoal < 140.0f || Now >= NextWaypointPickSec)
	{
		PickNextPatrolGoal();
	}
	SteerTowardDirection((CurrentMoveGoal - GetActorLocation()).GetSafeNormal2D(), 0.85f);
}

void AVidaLocaNpcCharacter::PickNextPatrolGoal()
{
	const float Angle = FMath::FRandRange(0.0f, 2.0f * PI);
	const float Radius = FMath::FRandRange(450.0f, 1600.0f);
	CurrentMoveGoal = PatrolAnchor + FVector(FMath::Cos(Angle) * Radius, FMath::Sin(Angle) * Radius, 0.0f);
	NextWaypointPickSec = FPlatformTime::Seconds() + FMath::FRandRange(5.0f, 10.0f);
}

void AVidaLocaNpcCharacter::SteerTowardDirection(const FVector& WorldDir, float SpeedScale)
{
	if (WorldDir.IsNearlyZero())
	{
		return;
	}
	AddMovementInput(WorldDir, FMath::Clamp(SpeedScale, 0.0f, 1.0f));
}
