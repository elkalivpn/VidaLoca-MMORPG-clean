#include "VidaLocaNpcCharacter.h"
#include "Components/CapsuleComponent.h"
#include "GameFramework/CharacterMovementComponent.h"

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
	PatrolAnchor = GetActorLocation();
	ConfigureRole(Role);
	PickNextPatrolGoal();
}

void AVidaLocaNpcCharacter::ConfigureRole(EVidaLocaNpcRole InRole)
{
	Role = InRole;
	Tags.Remove(TEXT("StreetTarget"));

	if (Role == EVidaLocaNpcRole::Civilian)
	{
		BehaviorState = EVidaLocaNpcBehavior::Patrol;
		GetCharacterMovement()->MaxWalkSpeed = PatrolWalkSpeed;
		return;
	}

	Tags.AddUnique(TEXT("StreetTarget"));
	if (Role == EVidaLocaNpcRole::PoliceOfficer || Role == EVidaLocaNpcRole::SwatUnit)
	{
		PursuitSprintSpeed = (Role == EVidaLocaNpcRole::SwatUnit) ? 530.0f : 475.0f;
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
	if (Role != EVidaLocaNpcRole::Civilian && TargetActor)
	{
		BehaviorState = EVidaLocaNpcBehavior::Pursue;
	}
}

void AVidaLocaNpcCharacter::AlertGunshot(const FVector& ShotOriginCm)
{
	const float Dist = FVector::Dist(GetActorLocation(), ShotOriginCm);
	if (Role == EVidaLocaNpcRole::Civilian && Dist < 2800.0f)
	{
		BehaviorState = EVidaLocaNpcBehavior::Flee;
		FleeSource = ShotOriginCm;
		FleeExpiresSec = FPlatformTime::Seconds() + 8.0;
		GetCharacterMovement()->MaxWalkSpeed = PursuitSprintSpeed;
		return;
	}

	if (Role != EVidaLocaNpcRole::Civilian && Dist < 4500.0f)
	{
		BehaviorState = EVidaLocaNpcBehavior::Pursue;
		GetCharacterMovement()->MaxWalkSpeed = PursuitSprintSpeed;
	}
}

void AVidaLocaNpcCharacter::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);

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
