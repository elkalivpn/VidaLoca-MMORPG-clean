#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "VidaLocaSecretDiscovery.generated.h"

class USphereComponent;
class UPointLightComponent;
class AVidaLocaCharacter;

UENUM(BlueprintType)
enum class EVidaLocaSecretType : uint8
{
	LegendaryWeapon UMETA(DisplayName = "Arma Legendaria"),
	HiddenSupercar UMETA(DisplayName = "Superdeportivo Oculto"),
	SecretMission UMETA(DisplayName = "Mision Secreta"),
	UniqueRelic UMETA(DisplayName = "Reliquia Unica"),
};

UCLASS()
class VIDALOCA_API AVidaLocaSecretDiscovery : public AActor
{
	GENERATED_BODY()

public:
	AVidaLocaSecretDiscovery();

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "VidaLoca|Secrets")
	TObjectPtr<USceneComponent> SceneRoot;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "VidaLoca|Secrets")
	TObjectPtr<USphereComponent> TriggerSphere;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "VidaLoca|Secrets")
	TObjectPtr<UPointLightComponent> SubtleBeaconLight;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Secrets")
	FString SecretId = TEXT("secret_madrid_01");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Secrets")
	FString SecretTitle = TEXT("El Cid .500 Legendaria");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Secrets")
	FString RewardSummary = TEXT("+Arma Legendaria El Cid .500 | +2.500 EUR | +25 VC");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Secrets")
	EVidaLocaSecretType SecretType = EVidaLocaSecretType::LegendaryWeapon;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Secrets")
	bool bDiscovered = false;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Secrets")
	bool ClaimSecret(AVidaLocaCharacter* Player);

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Secrets")
	FString GetPromptText() const;

protected:
	virtual void BeginPlay() override;

private:
	UFUNCTION()
	void HandleOverlapBegin(
		UPrimitiveComponent* OverlappedComp,
		AActor* OtherActor,
		UPrimitiveComponent* OtherComp,
		int32 OtherBodyIndex,
		bool bFromSweep,
		const FHitResult& SweepResult);

	UFUNCTION()
	void HandleOverlapEnd(
		UPrimitiveComponent* OverlappedComp,
		AActor* OtherActor,
		UPrimitiveComponent* OtherComp,
		int32 OtherBodyIndex);
};
