#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "VidaLocaNpcCharacter.generated.h"

UENUM(BlueprintType)
enum class EVidaLocaNpcRole : uint8
{
	Civilian,
	StreetThug,
	PoliceOfficer,
	SwatUnit
};

UENUM(BlueprintType)
enum class EVidaLocaNpcBehavior : uint8
{
	Patrol,
	Flee,
	Pursue,
	Engage
};

UCLASS()
class VIDALOCA_API AVidaLocaNpcCharacter : public ACharacter
{
	GENERATED_BODY()

public:
	AVidaLocaNpcCharacter();

	virtual void BeginPlay() override;
	virtual void Tick(float DeltaSeconds) override;
	virtual float TakeDamage(float DamageAmount, struct FDamageEvent const& DamageEvent, class AController* EventInstigator, AActor* DamageCauser) override;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|AI")
	EVidaLocaNpcRole NpcRole = EVidaLocaNpcRole::Civilian;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|AI")
	EVidaLocaNpcBehavior BehaviorState = EVidaLocaNpcBehavior::Patrol;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|AI")
	float PatrolWalkSpeed = 165.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|AI")
	float PursuitSprintSpeed = 460.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|AI")
	float EngageRangeCm = 1100.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|AI")
	float MaxHealth = 100.0f;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|AI")
	float CurrentHealth = 100.0f;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|AI")
	bool bIsDead = false;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|AI")
	void ConfigureRole(EVidaLocaNpcRole InRole);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|AI")
	void AlertGunshot(const FVector& ShotOriginCm, AActor* InstigatorActor = nullptr);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|AI")
	void SetPursuitTarget(AActor* TargetActor);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|AI")
	void ApplyLocalDamage(float DamageAmount, AActor* DamageCauser = nullptr);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|AI")
	void ApplyMeleeHit(float DamageAmount, const FVector& KnockbackImpulse, AActor* InstigatorActor = nullptr);

private:
	TWeakObjectPtr<AActor> PursuitTarget;
	FVector PatrolAnchor = FVector::ZeroVector;
	FVector CurrentMoveGoal = FVector::ZeroVector;
	FVector FleeSource = FVector::ZeroVector;
	double NextWaypointPickSec = 0.0;
	double FleeExpiresSec = 0.0;
	double LastNpcAttackSec = -10.0;

	void PickNextPatrolGoal();
	void SteerTowardDirection(const FVector& WorldDir, float SpeedScale = 1.0f);
};
